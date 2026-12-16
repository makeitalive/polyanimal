-- Players can find each other, keep a short friend list and visit a public profile that shows the
-- animals someone has collected. Everything shared is deliberately minimal: name, picture, title,
-- level, Explorer Plus badge and the collection. Never email, balances, rewards or verification.
--
-- Also: the leaderboard now says who has Explorer Plus (violet avatar ring), and the rewards overview
-- includes totals for the OTHER eligible players so the app can show a share estimate.

-- ── friends (one-way bookmarks) ───────────────────────────────────────────────────────────
create table if not exists public.friendships (
  player_id  uuid not null references public.profiles (id) on delete cascade,
  friend_id  uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (player_id, friend_id),
  check (player_id <> friend_id)
);
alter table public.friendships enable row level security;
revoke all on public.friendships from anon, authenticated;
drop policy if exists own_friends on public.friendships;
create policy own_friends on public.friendships for select to authenticated using (player_id = auth.uid() or public.is_admin());

-- ── public view of a player ───────────────────────────────────────────────────────────────
create or replace function public._public_summary(viewer uuid, pid uuid) returns jsonb
language sql stable as $$
  select jsonb_build_object(
    'playerId', p.id, 'displayName', p.display_name, 'avatarAnimalId', p.avatar_animal_id, 'title', p.title, 'level', p.level,
    'plus', public._is_plus(p.id),
    'animalsOwned', (select count(*) from public.owned_animals o where o.player_id = p.id),
    'isFriend', exists (select 1 from public.friendships f where f.player_id = viewer and f.friend_id = p.id),
    'isMe', p.id = viewer)
  from public.profiles p where p.id = pid
$$;

-- Plain-text "contains" search (no wildcards, so nothing to escape). 2–24 characters; with no text it lists players to meet.
create or replace function public.rpc_search_players(p_query text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare u uuid := public._uid(); q text := lower(btrim(coalesce(p_query, '')));
begin
  perform public._player(u);
  if char_length(q) > 24 then perform public._fail('validation', 'Search names are at most 24 characters.'); end if;
  if q <> '' and char_length(q) < 2 then perform public._fail('validation', 'Type at least 2 characters to search.'); end if;
  return coalesce((
    select jsonb_agg(public._public_summary(u, r.id) order by r.rn)
      from (
        select p.id, row_number() over (
                 order by case when q = '' then -p.level else 0 end,
                          case when q <> '' and left(lower(p.display_name), char_length(q)) = q then 0 else 1 end,
                          lower(p.display_name), p.id) as rn
          from public.profiles p
         where p.role = 'player' and p.status = 'active'
           and ((q = '' and p.id <> u) or (q <> '' and position(q in lower(p.display_name)) > 0))
         order by rn limit 20) r), '[]'::jsonb);
end $$;

create or replace function public.rpc_get_public_profile(p_player uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare u uuid := public._uid(); p public.profiles;
begin
  perform public._player(u);
  select * into p from public.profiles where id = p_player and role = 'player' and status = 'active';
  if not found then perform public._fail('not_found', 'That player could not be found.'); end if;
  return public._public_summary(u, p.id) || jsonb_build_object(
    'memberSince', p.created_at, 'featuredAnimalId', p.featured_animal_id,
    'collection', coalesce((select jsonb_agg(jsonb_build_object('animalId', o.animal_id, 'level', o.level) order by o.level desc, o.animal_id)
                              from public.owned_animals o where o.player_id = p.id), '[]'::jsonb));
end $$;

create or replace function public.rpc_list_friends() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare u uuid := public._uid();
begin
  perform public._player(u);
  return coalesce((
    select jsonb_agg(public._public_summary(u, x.id) order by lower(x.display_name), x.id)
      from (select p.id, p.display_name from public.friendships f join public.profiles p on p.id = f.friend_id
             where f.player_id = u and p.role = 'player' and p.status = 'active') x), '[]'::jsonb);
end $$;

-- Idempotent: adding someone who is already a friend is a no-op.
create or replace function public.rpc_add_friend(p_friend uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid := public._uid();
begin
  perform public._player(u);
  if p_friend is null or p_friend = u then perform public._fail('validation', 'You can’t add yourself.'); end if;
  if not exists (select 1 from public.profiles where id = p_friend and role = 'player' and status = 'active') then
    perform public._fail('not_found', 'That player could not be found.');
  end if;
  if exists (select 1 from public.friendships where player_id = u and friend_id = p_friend) then return; end if;
  if (select count(*) from public.friendships where player_id = u) >= 100 then perform public._fail('validation', 'You can have up to 100 friends.'); end if;
  insert into public.friendships (player_id, friend_id, created_at) values (u, p_friend, public.game_now()) on conflict do nothing;
end $$;

create or replace function public.rpc_remove_friend(p_friend uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid := public._uid();
begin
  delete from public.friendships where player_id = u and friend_id = p_friend;
end $$;

-- ── leaderboard: add the Explorer Plus flag ───────────────────────────────────────────────
create or replace function public.rpc_get_leaderboard() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare u uuid := public._uid(); per text := public.manila_period(public.game_now());
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object('rank', r.rank, 'playerId', r.id, 'displayName', r.display_name, 'avatarAnimalId', r.avatar_animal_id,
             'title', r.title, 'level', r.level, 'points', r.pts, 'isMe', r.id = u, 'plus', public._is_plus(r.id)) order by r.rank)
    from (
      select x.*, row_number() over (order by x.pts desc, x.id) as rank
        from (
          select p.id, p.display_name, p.avatar_animal_id, p.title, p.level, coalesce(a.pts, 0) as pts
            from public.profiles p
            left join (select player_id, sum(points)::int as pts from public.activity_events where period = per group by player_id) a on a.player_id = p.id
           where p.role = 'player' and p.status = 'active') x
       where x.pts > 0 or x.id = u) r
   where r.rank <= 25), '[]'::jsonb);
end $$;

-- ── rewards overview: totals for everyone else who qualifies (no names) ───────────────────
create or replace function public.rpc_get_rewards_overview() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare u uuid := public._uid(); per text := public.manila_period(public.game_now()); pl public.profiles; pts int; past jsonb; allocs jsonb; claims jsonb; peers jsonb;
begin
  select * into pl from public.profiles where id = u;
  pts := public._points_in_period(u, per);
  select coalesce(jsonb_agg(public._public_pool(p.period) order by p.period desc), '[]'::jsonb) into past
    from public.reward_pools p where p.period < per and p.status in ('allocated', 'closed');
  select coalesce(jsonb_agg(public._alloc_json(a) order by a.period desc), '[]'::jsonb) into allocs from public.reward_allocations a where a.player_id = u;
  select coalesce(jsonb_agg(public._claim_json(c) order by c.submitted_at desc), '[]'::jsonb) into claims from public.reward_claims c where c.player_id = u;
  select jsonb_build_object('eligiblePlayers', count(*), 'eligiblePoints', coalesce(sum(t.points), 0)::bigint) into peers
    from public._eligible_points(per) t where t.player_id <> u;
  return jsonb_build_object('currentPeriod', per, 'currentPool', public._public_pool(per), 'pastPools', past,
    'pointsThisPeriod', pts, 'minPoints', public._rule('min_points_for_reward'), 'meetsMinPoints', pts >= public._rule('min_points_for_reward'),
    'balance', public._reward_balance_json(u), 'allocations', allocs, 'claims', claims,
    'claimRules', jsonb_build_object('minClaimCentavos', public._rule('min_claim_centavos'), 'verified', pl.verified, 'payoutsEnabled', public._flag('payouts_enabled')),
    'peers', peers);
end $$;

-- Privileges. PostgreSQL gives every new function EXECUTE to PUBLIC, and a schema-level
-- "alter default privileges ... revoke" cannot take that away — so lock the new functions explicitly,
-- exactly as 0005 does for its own, then open only the player-facing rpc_* ones to signed-in users.
-- (_public_summary is internal: the rpc_* functions are security definer and call it as the owner.)
revoke execute on function
  public._public_summary(uuid, uuid), public.rpc_search_players(text), public.rpc_get_public_profile(uuid),
  public.rpc_list_friends(), public.rpc_add_friend(uuid), public.rpc_remove_friend(uuid)
  from public, anon, authenticated;
grant execute on function
  public.rpc_search_players(text), public.rpc_get_public_profile(uuid),
  public.rpc_list_friends(), public.rpc_add_friend(uuid), public.rpc_remove_friend(uuid)
  to authenticated;
