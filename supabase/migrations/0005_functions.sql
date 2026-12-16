-- Server-side game logic. Every function is SECURITY DEFINER and checks auth.uid() itself.
-- Clients call these through supabase.rpc(); they can never write tables directly (see 0003_rls.sql).
--
-- Error convention: raise exception '<message>' using hint = '<api code>'  (the web adapter maps the
-- hint to ApiError codes: validation, forbidden, not_found, conflict, already_done, not_enough_coins,
-- level_locked, payments_disabled, payouts_disabled, suspended, not_signed_in).

-- ═══════════════════════════════ internal helpers (not granted to clients) ══════════════════
create or replace function public._fail(code text, msg text) returns void
language plpgsql as $$ begin raise exception '%', msg using hint = code, errcode = 'P0001'; end $$;

create or replace function public._rule(k text) returns bigint
language plpgsql stable as $$
declare v bigint;
begin
  select value into v from public.game_rules where key = k;
  if v is null then raise exception 'Missing game rule %', k; end if;
  return v;
end $$;

create or replace function public._uid() returns uuid
language plpgsql stable as $$
declare u uuid := auth.uid();
begin
  if u is null then perform public._fail('not_signed_in', 'Please sign in.'); end if;
  return u;
end $$;

create or replace function public._player(u uuid) returns public.profiles
language plpgsql stable as $$
declare p public.profiles;
begin
  select * into p from public.profiles where id = u;
  if not found then perform public._fail('not_found', 'Player not found.'); end if;
  if p.status = 'suspended' then perform public._fail('suspended', 'This account is suspended. Please contact support.'); end if;
  return p;
end $$;

create or replace function public._require_admin() returns uuid
language plpgsql stable as $$
begin
  if not public.is_admin() then perform public._fail('forbidden', 'Admins only.'); end if;
  return auth.uid();
end $$;

create or replace function public._audit(actor text, act text, target text, detail text) returns void
language sql as $$ insert into public.audit_log (at, actor, action, target, detail) values (public.game_now(), actor, act, target, detail) $$;

-- Idempotency: first call stores its result; any repeat with the same key returns that result untouched.
create or replace function public._idem_get(u uuid, k text) returns jsonb
language plpgsql as $$
declare r jsonb;
begin
  if k is null or char_length(k) < 8 then perform public._fail('validation', 'A request key is required.'); end if;
  perform pg_advisory_xact_lock(hashtextextended('idem:' || u::text || ':' || k, 0));
  select result into r from public.idempotency_keys where player_id = u and key = k;
  return r;
end $$;
create or replace function public._idem_put(u uuid, k text, op text, r jsonb) returns jsonb
language plpgsql as $$
begin
  insert into public.idempotency_keys (player_id, key, op, result) values (u, k, op, r);
  return r;
end $$;

-- time windows
create or replace function public._day_start(d date) returns timestamptz
language sql immutable as $$ select (d::timestamp at time zone 'UTC') - interval '8 hours' $$;

-- levels
create or replace function public._player_level(xp bigint) returns int
language plpgsql stable as $$
declare lvl int := 1; f bigint := public._rule('player_xp_factor'); mx int := public._rule('player_max_level');
begin
  while lvl < mx and xp >= f * (lvl + 1) * lvl loop lvl := lvl + 1; end loop;
  return lvl;
end $$;
create or replace function public._animal_level(xp bigint) returns int
language plpgsql stable as $$
declare lvl int := 1; f bigint := public._rule('animal_xp_factor'); mx int := public._rule('animal_max_level');
begin
  while lvl < mx and xp >= f * (lvl + 1) * lvl loop lvl := lvl + 1; end loop;
  return lvl;
end $$;

create or replace function public._is_plus(u uuid) returns boolean
language sql stable as $$
  select exists (select 1 from public.memberships m where m.player_id = u and m.active and m.renews_at > public.game_now())
$$;

-- the ONLY way a ledger row is written
create or replace function public._post_ledger(u uuid, w text, amt bigint, k text, why text, by text default 'system',
                                               idem text default null, reverses uuid default null)
returns public.ledger_entries
language plpgsql as $$
declare e public.ledger_entries;
begin
  begin
    insert into public.ledger_entries (wallet, player_id, amount, kind, reason, created_by, idem_key, reverses_id, created_at)
    values (w, u, amt, k, why, by, idem, reverses, public.game_now())
    returning * into e;
  exception
    when check_violation then
      if sqlerrm like 'Not enough%' then perform public._fail(case w when 'coins' then 'not_enough_coins' else 'validation' end, sqlerrm); end if;
      raise;
    when unique_violation then
      perform public._fail('conflict', 'This transaction has already been recorded.');
  end;
  return e;
end $$;

-- ═══════════════════════════════ catalogue grants ═══════════════════════════════════════════
create or replace function public._owns_grant(u uuid, g jsonb) returns boolean
language plpgsql stable as $$
declare gk text := g->>'kind'; gid text := g->>'id';
begin
  if gk = 'animal' then return exists (select 1 from public.owned_animals where player_id = u and animal_id = gid); end if;
  if gk = 'cosmetic' and exists (select 1 from public.cosmetics where id = gid and free) then return true; end if;
  return exists (select 1 from public.inventory i where i.player_id = u and i.kind = gk and i.item_id = gid);
end $$;

-- returns the display name of what was newly granted, or null if already owned
create or replace function public._grant_item(u uuid, g jsonb, src text) returns text
language plpgsql as $$
declare gk text := g->>'kind'; gid text := g->>'id'; nm text;
begin
  if public._owns_grant(u, g) then return null; end if;
  if gk = 'animal' then
    select name into nm from public.animals where id = gid;
    if nm is null then perform public._fail('not_found', 'Animal not found.'); end if;
    insert into public.owned_animals (player_id, animal_id, source, acquired_at)
      values (u, gid, case src when 'coins' then 'coins' when 'reward' then 'reward' when 'starter' then 'starter' else 'purchase' end, public.game_now());
    update public.profiles set featured_animal_id = coalesce(featured_animal_id, gid), avatar_animal_id = coalesce(avatar_animal_id, gid) where id = u;
    return nm;
  end if;
  insert into public.inventory (player_id, kind, item_id, source, acquired_at) values (u, gk, gid, src, public.game_now());
  if gk = 'cosmetic' then select name into nm from public.cosmetics where id = gid;
  else select name into nm from public.decor_packs where id = gid; end if;
  return coalesce(nm, gid);
end $$;

-- ═══════════════════════════════ verified activity ══════════════════════════════════════════
create or replace function public._points_today(u uuid) returns int
language sql stable as $$
  select coalesce(sum(points), 0)::int from public.activity_events where player_id = u and day = public.manila_day(public.game_now()) and capped
$$;

create or replace function public._streak_ending_on(u uuid, last_day date) returns int
language plpgsql stable as $$
declare n int := 0; d date := last_day;
begin
  while n < 400 and exists (select 1 from public.activity_events where player_id = u and kind = 'checkin' and day = d) loop
    n := n + 1; d := d - 1;
  end loop;
  return n;
end $$;

create or replace function public._current_streak(u uuid) returns int
language plpgsql stable as $$
declare d date := public.manila_day(public.game_now());
begin
  if exists (select 1 from public.activity_events where player_id = u and kind = 'checkin' and day = d) then return public._streak_ending_on(u, d); end if;
  return public._streak_ending_on(u, d - 1);
end $$;

create or replace function public._checkin_coins(streak int) returns int
language sql stable as $$
  select (public._rule('checkin_base_coins') + public._rule('checkin_streak_step_coins') * least(greatest(streak - 1, 0), public._rule('checkin_max_streak_steps')))::int
$$;

-- Shared reward path for every activity: daily cap, ledger posting, XP/levels, event row.
create or replace function public._apply_reward(
  u uuid, p_kind text, p_sub text, p_title text, p_animal text, p_coins int, p_xp int, p_animal_xp int, p_points int,
  p_capped boolean, p_ledger_kind text, p_reason text, p_idem text, p_message text
) returns jsonb
language plpgsql as $$
declare
  pl public.profiles; room int; pts int; capped_out boolean := false; ref text; ev bigint;
  lvl_from int; lvl_to int; up jsonb; aup jsonb; o public.owned_animals; a_from int; a_to int; t timestamptz := public.game_now();
begin
  pl := public._player(u);
  pts := p_points;
  if p_capped then
    room := greatest(0, public._rule('daily_activity_point_cap')::int - public._points_today(u));
    pts := least(p_points, room);
    capped_out := pts < p_points;
  end if;
  if p_coins > 0 then
    ref := (public._post_ledger(u, 'coins', p_coins, p_ledger_kind, p_reason, 'system', p_idem)).tx_ref;
  end if;
  if p_xp > 0 then
    lvl_from := public._player_level(pl.xp);
    update public.profiles set xp = xp + p_xp, level = public._player_level(xp + p_xp), last_active_at = t where id = u;
    lvl_to := public._player_level(pl.xp + p_xp);
    if lvl_to > lvl_from then up := jsonb_build_object('from', lvl_from, 'to', lvl_to); end if;
  else
    update public.profiles set last_active_at = t where id = u;
  end if;
  if p_animal is not null and coalesce(p_animal_xp, 0) > 0 then
    select * into o from public.owned_animals where player_id = u and animal_id = p_animal for update;
    if found then
      a_from := o.level;
      a_to := public._animal_level(o.xp + p_animal_xp);
      update public.owned_animals set xp = xp + p_animal_xp, level = a_to where player_id = u and animal_id = p_animal;
      if a_to > a_from then aup := jsonb_build_object('animalId', p_animal, 'from', a_from, 'to', a_to); end if;
    end if;
  end if;
  insert into public.activity_events (player_id, kind, sub, animal_id, title, coins, xp, points, capped, at, day, period)
    values (u, p_kind, p_sub, p_animal, p_title, p_coins, p_xp, pts, p_capped, t, public.manila_day(t), public.manila_period(t))
    returning id into ev;
  return jsonb_build_object('eventId', 'evt_' || ev, 'kind', p_kind, 'coins', p_coins, 'xp', p_xp, 'animalXp', coalesce(p_animal_xp, 0),
    'points', pts, 'pointsCapped', capped_out, 'playerLevelUp', up, 'animalLevelUp', aup, 'ledgerRef', ref, 'message', p_message, 'replayed', false);
end $$;

create or replace function public.rpc_daily_check_in(p_key text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid := public._uid(); r jsonb; d date := public.manila_day(public.game_now()); streak int;
begin
  r := public._idem_get(u, p_key);
  if r is not null then return r || '{"replayed":true}'; end if;
  perform public._player(u);
  if exists (select 1 from public.activity_events where player_id = u and kind = 'checkin' and day = d) then
    perform public._fail('already_done', 'You''ve already checked in today. Come back tomorrow!');
  end if;
  streak := public._streak_ending_on(u, d - 1) + 1;
  r := public._apply_reward(u, 'checkin', null, 'Daily check-in · day ' || streak, null, public._checkin_coins(streak), public._rule('checkin_xp')::int, 0,
    public._rule('checkin_points')::int, true, 'checkin_reward', 'Daily check-in (day ' || streak || ' streak)', null,
    case when streak > 1 then streak || '-day streak! Welcome back.' else 'Welcome to the zoo!' end) || jsonb_build_object('streak', streak);
  return public._idem_put(u, p_key, 'check_in', r);
end $$;

create or replace function public._care(u uuid, p_animal text, p_type text) returns jsonb
language plpgsql as $$
declare nm text; d date := public.manila_day(public.game_now()); verb text; title text; axp int;
begin
  if p_type not in ('feed','play','groom') then perform public._fail('validation', 'Unknown care activity.'); end if;
  if not exists (select 1 from public.owned_animals where player_id = u and animal_id = p_animal) then
    perform public._fail('forbidden', 'You can only care for animals in your collection.');
  end if;
  select name into nm from public.animals where id = p_animal;
  if exists (select 1 from public.activity_events where player_id = u and kind = 'care' and sub = p_type and animal_id = p_animal and day = d) then
    perform public._fail('already_done', nm || ' has already been ' || case p_type when 'feed' then 'fed' when 'play' then 'played with' else 'groomed' end || ' today.');
  end if;
  title := case p_type when 'feed' then 'Fed' when 'play' then 'Played with' else 'Groomed' end;
  verb := case p_type when 'feed' then 'enjoyed a tasty snack' when 'play' then 'had a blast playing' else 'feels fresh and fluffy' end;
  axp := public._rule('care_animal_xp_' || p_type)::int;
  return public._apply_reward(u, 'care', p_type, title || ' ' || nm, p_animal, public._rule('care_coins')::int, public._rule('care_xp')::int, axp,
    public._rule('care_points')::int, true, 'care_reward', title || ' ' || nm, null, nm || ' ' || verb || '!');
end $$;

create or replace function public.rpc_care(p_animal text, p_type text, p_key text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid := public._uid(); r jsonb;
begin
  r := public._idem_get(u, p_key);
  if r is not null then return r || '{"replayed":true}'; end if;
  perform public._player(u);
  return public._idem_put(u, p_key, 'care', public._care(u, p_animal, p_type));
end $$;

-- Explorer Plus convenience: same rewards, same daily cap — it only saves taps.
create or replace function public.rpc_care_all(p_key text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid := public._uid(); r jsonb; a record; t text; one jsonb; n int := 0;
  coins int := 0; xp int := 0; axp int := 0; pts int := 0; capped boolean := false; last_ev text; last_ref text; lup jsonb; alup jsonb;
begin
  r := public._idem_get(u, p_key);
  if r is not null then return r || '{"replayed":true}'; end if;
  perform public._player(u);
  if not public._is_plus(u) then perform public._fail('forbidden', '“Care for everyone” is an Explorer Plus convenience.'); end if;
  for a in select animal_id from public.owned_animals where player_id = u order by animal_id loop
    foreach t in array array['feed','play','groom'] loop
      if not exists (select 1 from public.activity_events where player_id = u and kind = 'care' and sub = t and animal_id = a.animal_id and day = public.manila_day(public.game_now())) then
        one := public._care(u, a.animal_id, t);
        n := n + 1; coins := coins + (one->>'coins')::int; xp := xp + (one->>'xp')::int; axp := axp + (one->>'animalXp')::int; pts := pts + (one->>'points')::int;
        capped := capped or (one->>'pointsCapped')::boolean; last_ev := one->>'eventId'; last_ref := one->>'ledgerRef';
        lup := coalesce(lup, one->'playerLevelUp'); alup := coalesce(alup, one->'animalLevelUp');
      end if;
    end loop;
  end loop;
  if n = 0 then perform public._fail('already_done', 'Everyone has already been cared for today.'); end if;
  return public._idem_put(u, p_key, 'care_all', jsonb_build_object('eventId', last_ev, 'kind', 'care', 'message', 'Cared for your animals (' || n || ' activities).',
    'replayed', false, 'coins', coins, 'xp', xp, 'animalXp', axp, 'points', pts, 'pointsCapped', capped, 'ledgerRef', last_ref, 'playerLevelUp', lup, 'animalLevelUp', alup));
end $$;

create or replace function public.rpc_explore(p_dest text, p_animal text, p_key text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid := public._uid(); r jsonb; dest public.destinations; o public.owned_animals; an public.animals; d date := public.manila_day(public.game_now());
  stat int; coins int;
begin
  r := public._idem_get(u, p_key);
  if r is not null then return r || '{"replayed":true}'; end if;
  perform public._player(u);
  select * into dest from public.destinations where id = p_dest;
  if not found then perform public._fail('validation', 'Unknown destination.'); end if;
  select * into o from public.owned_animals where player_id = u and animal_id = p_animal;
  if not found then perform public._fail('forbidden', 'Choose an animal from your collection.'); end if;
  if exists (select 1 from public.activity_events where player_id = u and kind = 'explore' and sub = p_dest and day = d) then
    perform public._fail('already_done', 'You''ve already explored this destination today.');
  end if;
  select * into an from public.animals where id = p_animal;
  stat := round((an.base_stats->>dest.stat)::numeric + (an.growth->>dest.stat)::numeric * (o.level - 1))::int;
  coins := dest.base_coins + floor(stat * public._rule('explore_stat_coin_factor'))::int;
  r := public._apply_reward(u, 'explore', p_dest, an.name || ' explored ' || initcap(replace(dest.id, '-', ' ')), p_animal, coins, public._rule('explore_xp')::int, public._rule('explore_animal_xp')::int,
    public._rule('explore_points')::int, true, 'explore_reward', 'Exploration: ' || initcap(replace(dest.id, '-', ' ')) || ' with ' || an.name, null,
    an.name || ' came back with ' || coins || ' coins!');
  return public._idem_put(u, p_key, 'explore', r);
end $$;

-- ═══════════════════════════════ quests ═════════════════════════════════════════════════════
-- Three daily quests run each day. The daily-quests job pre-creates tomorrow's picks; if it has not run
-- yet, the picks are created on first use. Selection is deterministic (md5 of day + quest id).
create or replace function public.ensure_daily_quests(p_day date) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('dq:' || p_day::text, 0));
  if exists (select 1 from public.daily_quest_schedule where day = p_day) then return; end if;
  insert into public.daily_quest_schedule (day, quest_id)
    select p_day, id from public.quest_defs where cadence = 'daily' and active
    order by md5(p_day::text || ':' || id) limit public._rule('daily_quest_count');
end $$;

create or replace function public._metric_value(u uuid, metric text, t0 timestamptz, t1 timestamptz) returns int
language plpgsql stable as $$
declare n int;
begin
  case metric
    when 'animals_owned' then select count(*) into n from public.owned_animals where player_id = u;
    when 'rare_owned' then select count(*) into n from public.owned_animals o join public.animals a on a.id = o.animal_id where o.player_id = u and a.rarity in ('rare','epic','legendary');
    when 'max_animal_level' then select coalesce(max(level), 0) into n from public.owned_animals where player_id = u;
    when 'player_level' then select public._player_level(xp) into n from public.profiles where id = u;
    else
      select case metric
        when 'checkin' then count(*) filter (where kind = 'checkin')
        when 'checkin_days' then count(distinct day) filter (where kind = 'checkin')
        when 'care_feed' then count(*) filter (where kind = 'care' and sub = 'feed')
        when 'care_play' then count(*) filter (where kind = 'care' and sub = 'play')
        when 'care_groom' then count(*) filter (where kind = 'care' and sub = 'groom')
        when 'care_any' then count(*) filter (where kind = 'care')
        when 'care_days' then count(distinct day) filter (where kind = 'care')
        when 'explore' then count(*) filter (where kind = 'explore')
        else 0 end into n
      from public.activity_events where player_id = u and at >= t0 and at < t1;
  end case;
  return coalesce(n, 0);
end $$;

create or replace function public._quest_views(u uuid)
returns table (instance_key text, quest_id text, cadence text, progress int, target int, status text, ends_at timestamptz)
language plpgsql as $$
declare
  t timestamptz := public.game_now(); d date := public.manila_day(t); wk date := public.manila_week_start(d);
  plus boolean := public._is_plus(u); q public.quest_defs; season public.seasons; k text; t0 timestamptz; t1 timestamptz; locked boolean; prog int;
begin
  perform public.ensure_daily_quests(d);
  select sn.* into season from public.seasons sn where t >= sn.starts_at and t <= sn.ends_at limit 1;
  for q in select qd.* from public.quest_defs qd where qd.active order by qd.cadence, qd.id loop
    locked := false;
    if q.cadence = 'daily' then
      if not exists (select 1 from public.daily_quest_schedule s where s.day = d and s.quest_id = q.id) then continue; end if;
      k := 'd:' || d || ':' || q.id; t0 := public._day_start(d); t1 := public._day_start(d + 1);
    elsif q.cadence = 'plus' then
      k := 'p:' || d || ':' || q.id; t0 := public._day_start(d); t1 := public._day_start(d + 1); locked := not plus;
    elsif q.cadence = 'weekly' then
      k := 'w:' || wk || ':' || q.id; t0 := public._day_start(wk); t1 := public._day_start(wk + 7);
    elsif q.cadence = 'seasonal' then
      if season.id is null or q.season_id is distinct from season.id then continue; end if;
      k := 's:' || season.id || ':' || q.id; t0 := season.starts_at; t1 := season.ends_at;
    else
      k := 'm:' || q.id; t0 := '-infinity'; t1 := 'infinity';
    end if;
    prog := least(q.target, public._metric_value(u, q.metric, t0, t1));
    instance_key := k; quest_id := q.id; cadence := q.cadence; progress := prog; target := q.target; ends_at := case when t1 = 'infinity' then null else t1 end;
    status := case
      when exists (select 1 from public.quest_claims c where c.player_id = u and c.instance_key = k) then 'claimed'
      when locked then 'locked'
      when prog >= q.target then 'claimable' else 'in_progress' end;
    return next;
  end loop;
end $$;

create or replace function public.rpc_list_quests() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid := public._uid(); t timestamptz := public.game_now(); season public.seasons;
begin
  select sn.* into season from public.seasons sn where t >= sn.starts_at and t <= sn.ends_at limit 1;
  return jsonb_build_object(
    'quests', coalesce((select jsonb_agg(jsonb_build_object('instanceKey', v.instance_key, 'questId', v.quest_id, 'progress', v.progress, 'target', v.target, 'status', v.status, 'endsAt', v.ends_at)) from public._quest_views(u) v), '[]'::jsonb),
    'season', case when season.id is null then null else jsonb_build_object('id', season.id, 'name', season.name, 'description', season.description, 'startsAt', season.starts_at, 'endsAt', season.ends_at) end);
end $$;

create or replace function public.rpc_claim_quest(p_instance text, p_key text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid := public._uid(); r jsonb; v record; q public.quest_defs; pts int; nm text;
begin
  r := public._idem_get(u, p_key);
  if r is not null then return r || '{"replayed":true}'; end if;
  perform public._player(u);
  select * into v from public._quest_views(u) x where x.instance_key = p_instance;
  if not found then perform public._fail('not_found', 'That quest is no longer available.'); end if;
  if v.status = 'claimed' then perform public._fail('already_done', 'You have already claimed this reward.'); end if;
  if v.status = 'locked' then perform public._fail('forbidden', 'This quest is for Explorer Plus members.'); end if;
  if v.status <> 'claimable' then perform public._fail('validation', 'This quest is not complete yet.'); end if;
  select * into q from public.quest_defs where id = v.quest_id;
  pts := case when q.cadence in ('plus','milestone') then 0 else q.reward_points end;   -- fair play, twice over (the table also forbids it)
  begin
    insert into public.quest_claims (player_id, instance_key, claimed_at) values (u, p_instance, public.game_now());
  exception when unique_violation then perform public._fail('already_done', 'You have already claimed this reward.');
  end;
  r := public._apply_reward(u, 'quest', q.id, 'Quest complete: ' || q.title, null, q.reward_coins, q.reward_xp, 0, pts, false, 'quest_reward',
    'Quest reward: ' || q.title, 'quest:' || p_instance, 'Quest complete — ' || q.title || '!');
  if q.reward_item is not null then
    nm := public._grant_item(u, q.reward_item, 'reward');
    if nm is not null then r := jsonb_set(r, '{message}', to_jsonb((r->>'message') || ' You unlocked ' || nm || '.')); end if;
  end if;
  return public._idem_put(u, p_key, 'claim_quest', r);
end $$;

create or replace function public.rpc_activity_status() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid := public._uid(); d date := public.manila_day(public.game_now()); streak int; care jsonb; expl jsonb; done boolean;
begin
  streak := public._current_streak(u);
  done := exists (select 1 from public.activity_events where player_id = u and kind = 'checkin' and day = d);
  select coalesce(jsonb_object_agg(animal_id, types), '{}'::jsonb) into care from (
    select animal_id, jsonb_object_agg(sub, true) as types from public.activity_events where player_id = u and day = d and kind = 'care' group by animal_id) x;
  select coalesce(jsonb_object_agg(sub, true), '{}'::jsonb) into expl from public.activity_events where player_id = u and day = d and kind = 'explore';
  return jsonb_build_object('day', d, 'checkedIn', done, 'streak', streak, 'nextCheckInCoins', public._checkin_coins(streak + 1),
    'pointsToday', public._points_today(u), 'pointsCap', public._rule('daily_activity_point_cap'), 'care', care, 'explore', expl);
end $$;

-- ═══════════════════════════════ collection, shop, membership ═══════════════════════════════
create or replace function public.rpc_choose_starter(p_animal text, p_key text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid := public._uid(); r jsonb;
begin
  r := public._idem_get(u, p_key);
  if r is not null then return r; end if;
  perform public._player(u);
  if exists (select 1 from public.owned_animals where player_id = u) then perform public._fail('conflict', 'You already have a starter animal.'); end if;
  if not exists (select 1 from public.animals where id = p_animal and active and starter) then perform public._fail('validation', 'Pick one of the starter animals.'); end if;
  perform public._grant_item(u, jsonb_build_object('kind', 'animal', 'id', p_animal), 'starter');
  update public.profiles set featured_animal_id = p_animal, avatar_animal_id = p_animal where id = u;
  return public._idem_put(u, p_key, 'starter', jsonb_build_object('animalId', p_animal));
end $$;

create or replace function public.rpc_acquire_animal(p_animal text, p_key text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid := public._uid(); r jsonb; pl public.profiles; a public.animals; tx public.ledger_entries;
begin
  r := public._idem_get(u, p_key);
  if r is not null then return r; end if;
  pl := public._player(u);
  select * into a from public.animals where id = p_animal and active;
  if not found then perform public._fail('not_found', 'That animal is not available.'); end if;
  if exists (select 1 from public.owned_animals where player_id = u and animal_id = p_animal) then perform public._fail('already_done', a.name || ' is already in your collection.'); end if;
  if public._player_level(pl.xp) < a.min_player_level then perform public._fail('level_locked', a.name || ' unlocks at player level ' || a.min_player_level || '.'); end if;
  tx := public._post_ledger(u, 'coins', -a.coin_price, 'animal_purchase', 'Collected ' || a.name || ' with Game Coins');
  perform public._grant_item(u, jsonb_build_object('kind', 'animal', 'id', p_animal), 'coins');
  insert into public.orders (player_id, product_id, method, coins, ledger_id) values (u, 'animal:' || p_animal, 'coins', a.coin_price, tx.id);
  -- a purchase never adds points
  insert into public.activity_events (player_id, kind, sub, animal_id, title, coins, xp, points, capped, at, day, period)
    values (u, 'purchase', p_animal, p_animal, 'Collected ' || a.name, -a.coin_price, 0, 0, false, public.game_now(), public.manila_day(public.game_now()), public.manila_period(public.game_now()));
  return public._idem_put(u, p_key, 'acquire', jsonb_build_object('txRef', tx.tx_ref));
end $$;

create or replace function public.rpc_purchase_with_coins(p_product text, p_key text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid := public._uid(); r jsonb; pl public.profiles; p public.products; g jsonb; tx public.ledger_entries; granted text[] := '{}'; nm text; an public.animals;
begin
  r := public._idem_get(u, p_key);
  if r is not null then return r; end if;
  pl := public._player(u);
  select * into p from public.products where id = p_product and active;
  if not found then perform public._fail('not_found', 'That item is not available.'); end if;
  if p.coin_price is null then perform public._fail('validation', 'This item is not sold for Game Coins.'); end if;
  if not exists (select 1 from jsonb_array_elements(p.grants) x where not public._owns_grant(u, x.value)) then perform public._fail('already_done', 'You already own everything in this item.'); end if;
  for g in select * from jsonb_array_elements(p.grants) loop
    if g->>'kind' = 'animal' and not public._owns_grant(u, g) then
      select * into an from public.animals where id = g->>'id';
      if public._player_level(pl.xp) < an.min_player_level then perform public._fail('level_locked', an.name || ' unlocks at player level ' || an.min_player_level || '.'); end if;
    end if;
  end loop;
  tx := public._post_ledger(u, 'coins', -p.coin_price, 'purchase', 'Bought ' || p.name || ' with Game Coins');
  for g in select * from jsonb_array_elements(p.grants) loop
    nm := public._grant_item(u, g, 'coins');
    if nm is not null then granted := granted || nm; end if;
  end loop;
  insert into public.orders (player_id, product_id, method, coins, ledger_id) values (u, p.id, 'coins', p.coin_price, tx.id);
  insert into public.activity_events (player_id, kind, sub, title, coins, xp, points, capped, at, day, period)
    values (u, 'purchase', p.id, 'Collected ' || p.name, -p.coin_price, 0, 0, false, public.game_now(), public.manila_day(public.game_now()), public.manila_period(public.game_now()));
  return public._idem_put(u, p_key, 'purchase_coins', jsonb_build_object('txRef', tx.tx_ref, 'granted', to_jsonb(granted)));
end $$;

-- Peso checkout and memberships are NOT processed here. They stay disabled until the business, legal and
-- compliance review is complete and a payment provider webhook (not the browser) records a verified payment.
create or replace function public.rpc_purchase_with_pesos(p_product text, p_key text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public._uid();
  perform public._fail('payments_disabled', 'Peso checkout isn''t switched on yet. You can still collect this with Game Coins where it''s offered.');
  return null;
end $$;

create or replace function public.rpc_subscribe_membership(p_key text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public._uid();
  perform public._fail('payments_disabled', 'Membership checkout isn''t switched on yet.');
  return null;
end $$;

create or replace function public.rpc_cancel_membership() returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid := public._uid();
begin
  if not public._is_plus(u) then perform public._fail('validation', 'There is no active membership to cancel.'); end if;
  update public.memberships set cancel_at_period_end = true where player_id = u;
end $$;

create or replace function public.rpc_set_animal_display(p_animal text, p_patch jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid := public._uid(); o public.owned_animals; nxt jsonb; slot_name text; cid text; c public.cosmetics; plus boolean := public._is_plus(u); did text;
begin
  perform public._player(u);
  select * into o from public.owned_animals where player_id = u and animal_id = p_animal for update;
  if not found then perform public._fail('forbidden', 'You can only customise animals you have collected.'); end if;
  nxt := o.display || coalesce(p_patch, '{}'::jsonb);
  foreach slot_name in array array['backdrop','frame','pedestal','effect'] loop
    cid := nxt->>slot_name;
    continue when cid is null;
    select * into c from public.cosmetics where id = cid and cosmetics.slot = slot_name;
    if not found then perform public._fail('validation', 'Unknown ' || slot_name || '.'); end if;
    if c.plus_only and not plus then perform public._fail('forbidden', c.name || ' is for Explorer Plus members.'); end if;
    if not c.free and not exists (select 1 from public.inventory where player_id = u and kind = 'cosmetic' and item_id = cid) and not (c.plus_only and plus) then
      perform public._fail('forbidden', 'You don''t own ' || c.name || ' yet.');
    end if;
  end loop;
  for did in select jsonb_array_elements_text(coalesce(nxt->'decor', '[]'::jsonb)) loop
    if not exists (select 1 from public.inventory where player_id = u and kind = 'decor' and item_id = did) then perform public._fail('forbidden', 'You don''t own that habitat pack yet.'); end if;
  end loop;
  update public.owned_animals set display = nxt where player_id = u and animal_id = p_animal;
end $$;

create or replace function public.rpc_set_featured(p_animal text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid := public._uid();
begin
  if not exists (select 1 from public.owned_animals where player_id = u and animal_id = p_animal) then perform public._fail('forbidden', 'You can only feature animals you have collected.'); end if;
  update public.profiles set featured_animal_id = p_animal where id = u;
end $$;

create or replace function public.rpc_update_profile(p_name text, p_avatar text, p_title text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid := public._uid(); titles text[] := array['New Keeper','Friend of Animals','Zoo Explorer','Habitat Helper']; plus_titles text[] := array['Trail Blazer','Habitat Architect','Night Owl Keeper'];
begin
  perform public._player(u);
  if p_name is not null and char_length(btrim(p_name)) not between 2 and 24 then perform public._fail('validation', 'Use a display name of 2–24 characters.'); end if;
  if p_avatar is not null and not exists (select 1 from public.owned_animals where player_id = u and animal_id = p_avatar) then perform public._fail('forbidden', 'Pick an animal you have collected.'); end if;
  if p_title is not null and not (p_title = any (titles) or (public._is_plus(u) and p_title = any (plus_titles))) then perform public._fail('forbidden', 'That title isn''t available to you.'); end if;
  update public.profiles set display_name = coalesce(btrim(p_name), display_name), avatar_animal_id = coalesce(p_avatar, avatar_animal_id), title = coalesce(p_title, title) where id = u;
end $$;

create or replace function public.rpc_request_verification() returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid := public._uid();
begin
  perform public._player(u);
  update public.profiles set verification_requested = true where id = u and not verified;
end $$;

-- New auth users get a player profile (never an admin) and the welcome gift.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare nm text := coalesce(nullif(btrim(new.raw_user_meta_data->>'display_name'), ''), 'Keeper ' || substr(new.id::text, 1, 4));
begin
  if char_length(nm) not between 2 and 24 then nm := 'Keeper ' || substr(new.id::text, 1, 4); end if;
  insert into public.profiles (id, display_name) values (new.id, nm);
  insert into public.ledger_entries (wallet, player_id, amount, kind, reason, created_by, created_at)
    values ('coins', new.id, public._rule('welcome_coins'), 'welcome_bonus', 'Welcome gift', 'system', public.game_now());
  return new;
end $$;

-- ═══════════════════════════════ E · rewards, claims, wallet reads ═══════════════════════════
-- JSON shapes below match the TypeScript DTOs in src/types/index.ts, so the web adapter can pass them straight through.

create or replace function public._flag(k text) returns boolean
language sql stable as $$ select coalesce((select bool_value from public.platform_flags where key = k), false) $$;

create or replace function public._period_ok(p text) returns boolean
language sql immutable as $$ select coalesce(p ~ '^\d{4}-(0[1-9]|1[0-2])$', false) $$;

create or replace function public._period_start(p text) returns timestamptz
language sql stable as $$ select public._day_start((p || '-01')::date) $$;
create or replace function public._period_end(p text) returns timestamptz
language sql stable as $$ select public._day_start(((p || '-01')::date + interval '1 month')::date) $$;

create or replace function public._points_in_period(u uuid, per text) returns int
language sql stable as $$ select coalesce(sum(points), 0)::int from public.activity_events where player_id = u and period = per $$;

create or replace function public._ledger_balance(u uuid, w text) returns bigint
language sql stable as $$ select coalesce(sum(amount), 0)::bigint from public.ledger_entries where player_id = u and wallet = w and status = 'posted' $$;

create or replace function public._held_reward(u uuid) returns bigint
language sql stable as $$ select coalesce(sum(amount_centavos), 0)::bigint from public.reward_claims where player_id = u and status in ('submitted', 'approved') $$;

create or replace function public._reward_balance_json(u uuid) returns jsonb
language sql stable as $$
  select jsonb_build_object(
    'availableCentavos', public._ledger_balance(u, 'reward'),
    'heldCentavos', public._held_reward(u),
    'lifetimeAllocatedCentavos', (select coalesce(sum(amount), 0)::bigint from public.ledger_entries where player_id = u and wallet = 'reward' and kind = 'reward_allocation' and status = 'posted'))
$$;

create or replace function public._ledger_json(e public.ledger_entries) returns jsonb
language sql stable as $$
  select jsonb_build_object('id', e.id, 'txRef', e.tx_ref, 'wallet', e.wallet, 'playerId', e.player_id, 'amount', e.amount,
    'balanceAfter', e.balance_after, 'kind', e.kind, 'reason', e.reason, 'status', e.status,
    'effectiveStatus', case when exists (select 1 from public.ledger_entries r where r.reverses_id = e.id) then 'reversed' else e.status end,
    'reversesId', e.reverses_id, 'createdAt', e.created_at, 'createdBy', e.created_by, 'isDemo', e.is_demo)
$$;

create or replace function public._finance_json(f public.finance_records) returns jsonb
language sql stable as $$
  select jsonb_build_object('id', f.id, 'kind', f.kind, 'period', f.period, 'amountCentavos', f.amount_centavos, 'status', f.status,
    'description', f.description, 'reference', f.reference, 'recordedBy', f.recorded_by, 'createdAt', f.created_at, 'isDemo', f.is_demo,
    'voidedReason', f.voided_reason)
$$;

create or replace function public._claim_json(c public.reward_claims) returns jsonb
language sql stable as $$
  select jsonb_build_object('id', c.id, 'playerId', c.player_id, 'playerName', (select display_name from public.profiles where id = c.player_id),
    'amountCentavos', c.amount_centavos, 'status', c.status, 'payoutStatus', c.payout_status, 'submittedAt', c.submitted_at,
    'reviewedAt', c.reviewed_at, 'reviewNote', c.review_note,
    'holdRef', (select tx_ref from public.ledger_entries where id = c.hold_ledger_id),
    'releaseRef', (select tx_ref from public.ledger_entries where id = c.release_ledger_id), 'isDemo', c.is_demo)
$$;

create or replace function public._alloc_json(a public.reward_allocations) returns jsonb
language sql stable as $$
  select jsonb_build_object('id', a.id, 'period', a.period, 'playerId', a.player_id, 'playerName', (select display_name from public.profiles where id = a.player_id),
    'points', a.points, 'shareBps', a.share_bps, 'amountCentavos', a.amount_centavos, 'capped', a.capped,
    'ledgerRef', (select tx_ref from public.ledger_entries where id = a.ledger_id), 'createdAt', a.created_at)
$$;

-- allocations whose ledger entry has not been reversed
create or replace function public._allocated_total(per text) returns bigint
language sql stable as $$
  select coalesce(sum(a.amount_centavos), 0)::bigint from public.reward_allocations a
   where a.period = per and not exists (select 1 from public.ledger_entries r where r.reverses_id = a.ledger_id)
$$;

-- Hard ceiling: whatever the rules row says, the pool base can never be more than 20 % of eligible net revenue.
create or replace function public._pool_cap_bps() returns bigint
language sql stable as $$ select least(public._rule('pool_cap_bps'), 2000) $$;

-- Mirrors summarizeFinance(): only COLLECTED, non-void, non-demo records count; pending revenue is reported but never counted.
create or replace function public._finance_summary(per text) returns jsonb
language plpgsql stable as $$
declare g bigint; rf bigint; tx bigint; pf bigint; dc bigint; oe bigint; pend bigint; n int; net bigint; elig bigint;
begin
  select coalesce(sum(amount_centavos) filter (where status = 'collected' and kind = 'revenue'), 0)::bigint,
         coalesce(sum(amount_centavos) filter (where status = 'collected' and kind = 'refund'), 0)::bigint,
         coalesce(sum(amount_centavos) filter (where status = 'collected' and kind = 'tax'), 0)::bigint,
         coalesce(sum(amount_centavos) filter (where status = 'collected' and kind = 'processing_fee'), 0)::bigint,
         coalesce(sum(amount_centavos) filter (where status = 'collected' and kind = 'direct_cost'), 0)::bigint,
         coalesce(sum(amount_centavos) filter (where status = 'collected' and kind = 'operating_expense'), 0)::bigint,
         coalesce(sum(amount_centavos) filter (where status = 'pending' and kind = 'revenue'), 0)::bigint,
         (count(*) filter (where status = 'collected'))::int
    into g, rf, tx, pf, dc, oe, pend, n
    from public.finance_records where period = per and not is_demo and status <> 'void';
  net := g - rf - tx - pf - dc;
  elig := greatest(0, net);
  return jsonb_build_object('period', per, 'grossRevenue', g, 'refunds', rf, 'taxes', tx, 'processingFees', pf, 'directCosts', dc,
    'operatingExpenses', oe, 'pendingRevenue', pend, 'eligibleNetRevenue', elig, 'maxPool', (elig * public._pool_cap_bps()) / 10000, 'recordsCounted', n);
end $$;

create or replace function public._formula_json() returns jsonb
language sql stable as $$
  select jsonb_build_object('capBps', public._pool_cap_bps(), 'minPoints', public._rule('min_points_for_reward'), 'maxShareBps', public._rule('max_share_bps'))
$$;

-- What players may see of a pool: the funded figure is exactly 0 unless money is actually funded.
create or replace function public._public_pool(per text) returns jsonb
language plpgsql stable as $$
declare p public.reward_pools; got boolean; released boolean; live boolean;
begin
  select * into p from public.reward_pools where period = per; got := found;
  released := got and p.status in ('allocated', 'closed');
  live := got and p.status in ('funded', 'allocated', 'closed');
  return jsonb_build_object('period', per, 'status', case when got then p.status else 'none' end,
    'fundedCentavos', case when live then p.funded_centavos else 0 end,
    'allocatedCentavos', case when released then public._allocated_total(per) else 0 end,
    'eligiblePlayers', case when released then p.eligible_players else null end,
    'periodStart', public._period_start(per), 'periodEnd', public._period_end(per) - interval '1 millisecond',
    'formula', public._formula_json(), 'isDemo', false);
end $$;

create or replace function public._profile_json(u uuid) returns jsonb
language sql stable as $$
  select jsonb_build_object('id', p.id, 'verificationRequested', p.verification_requested, 'displayName', p.display_name,
    'avatarAnimalId', p.avatar_animal_id, 'title', p.title, 'xp', p.xp, 'level', p.level, 'createdAt', p.created_at,
    'verified', p.verified, 'status', p.status, 'featuredAnimalId', p.featured_animal_id,
    'streak', public._current_streak(p.id), 'plus', public._is_plus(p.id))
  from public.profiles p where p.id = u
$$;

create or replace function public.rpc_get_profile() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  return public._profile_json(public._uid());
end $$;

create or replace function public.rpc_get_wallet() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare u uuid := public._uid(); d date := public.manila_day(public.game_now()); earned bigint; life_e bigint; life_s bigint;
begin
  select coalesce(sum(amount) filter (where amount > 0 and public.manila_day(created_at) = d), 0)::bigint,
         coalesce(sum(amount) filter (where amount > 0), 0)::bigint,
         coalesce(-sum(amount) filter (where amount < 0), 0)::bigint
    into earned, life_e, life_s
    from public.ledger_entries where player_id = u and wallet = 'coins' and status = 'posted';
  return jsonb_build_object('coins', public._ledger_balance(u, 'coins'), 'coinsEarnedToday', earned, 'coinsLifetimeEarned', life_e,
    'coinsLifetimeSpent', life_s, 'reward', public._reward_balance_json(u), 'isDemo', false);
end $$;

create or replace function public.rpc_get_rewards_overview() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare u uuid := public._uid(); per text := public.manila_period(public.game_now()); pl public.profiles; pts int; past jsonb; allocs jsonb; claims jsonb;
begin
  select * into pl from public.profiles where id = u;
  pts := public._points_in_period(u, per);
  select coalesce(jsonb_agg(public._public_pool(p.period) order by p.period desc), '[]'::jsonb) into past
    from public.reward_pools p where p.period < per and p.status in ('allocated', 'closed');
  select coalesce(jsonb_agg(public._alloc_json(a) order by a.period desc), '[]'::jsonb) into allocs from public.reward_allocations a where a.player_id = u;
  select coalesce(jsonb_agg(public._claim_json(c) order by c.submitted_at desc), '[]'::jsonb) into claims from public.reward_claims c where c.player_id = u;
  return jsonb_build_object('currentPeriod', per, 'currentPool', public._public_pool(per), 'pastPools', past,
    'pointsThisPeriod', pts, 'minPoints', public._rule('min_points_for_reward'), 'meetsMinPoints', pts >= public._rule('min_points_for_reward'),
    'balance', public._reward_balance_json(u), 'allocations', allocs, 'claims', claims,
    'claimRules', jsonb_build_object('minClaimCentavos', public._rule('min_claim_centavos'), 'verified', pl.verified, 'payoutsEnabled', public._flag('payouts_enabled')));
end $$;

create or replace function public.rpc_get_leaderboard() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare u uuid := public._uid(); per text := public.manila_period(public.game_now());
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object('rank', r.rank, 'playerId', r.id, 'displayName', r.display_name, 'avatarAnimalId', r.avatar_animal_id,
             'title', r.title, 'level', r.level, 'points', r.pts, 'isMe', r.id = u) order by r.rank)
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

-- ═══════════════════════════════ reward claims (no payouts are processed) ═══════════════════
create or replace function public._release_hold(c public.reward_claims, by text, why text) returns public.ledger_entries
language plpgsql as $$
begin
  return public._post_ledger(c.player_id, 'reward', c.amount_centavos, 'claim_release', why || ' (claim ' || c.id || ')', by, 'release:' || c.id, c.hold_ledger_id);
end $$;

create or replace function public.rpc_submit_claim(p_amount bigint, p_key text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid := public._uid(); r jsonb; pl public.profiles; minc bigint := public._rule('min_claim_centavos'); avail bigint; hold public.ledger_entries; c public.reward_claims; cid uuid := gen_random_uuid();
begin
  r := public._idem_get(u, p_key);
  if r is not null then return r; end if;
  pl := public._player(u);
  perform pg_advisory_xact_lock(hashtextextended('claim:' || u::text, 0));
  if not pl.verified then perform public._fail('forbidden', 'Account verification is required before a reward can be claimed.'); end if;
  if p_amount is null or p_amount < minc then perform public._fail('validation', 'The minimum claim is ₱' || to_char(minc / 100.0, 'FM999990.00') || '.'); end if;
  avail := public._ledger_balance(u, 'reward');
  if p_amount > avail then perform public._fail('validation', 'That is more than your available Reward Balance.'); end if;
  hold := public._post_ledger(u, 'reward', -p_amount, 'claim_hold', 'Held for reward claim ' || cid, 'player');
  insert into public.reward_claims (id, player_id, amount_centavos, hold_ledger_id, submitted_at)
    values (cid, u, p_amount, hold.id, public.game_now()) returning * into c;
  return public._idem_put(u, p_key, 'submit_claim', public._claim_json(c));
end $$;

create or replace function public.rpc_cancel_claim(p_claim uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid := public._uid(); c public.reward_claims; rel public.ledger_entries;
begin
  select * into c from public.reward_claims where id = p_claim and player_id = u for update;
  if not found then perform public._fail('not_found', 'Claim not found.'); end if;
  if c.status <> 'submitted' then perform public._fail('conflict', 'Only a claim that is still awaiting review can be cancelled.'); end if;
  rel := public._release_hold(c, 'player', 'Claim cancelled by player');
  update public.reward_claims set status = 'cancelled', reviewed_at = public.game_now(), release_ledger_id = rel.id where id = c.id returning * into c;
  return public._claim_json(c);
end $$;

create or replace function public.rpc_admin_review_claim(p_claim uuid, p_decision text, p_note text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare a uuid := public._require_admin(); c public.reward_claims; ok boolean; rel public.ledger_entries; note text := btrim(coalesce(p_note, ''));
begin
  select * into c from public.reward_claims where id = p_claim for update;
  if not found then perform public._fail('not_found', 'Claim not found.'); end if;
  if c.status <> 'submitted' then perform public._fail('conflict', 'This claim is already ' || c.status || '.'); end if;
  if p_decision = 'approve' then
    select verified into ok from public.profiles where id = c.player_id;
    if not ok then perform public._fail('validation', 'The player is not verified. Verify them first.'); end if;
    -- Payouts are NOT integrated. Approval records the decision only — no money moves and the claim is never shown as paid.
    update public.reward_claims
       set status = 'approved', payout_status = case when public._flag('payouts_enabled') then 'not_started' else 'awaiting_payout_integration' end,
           reviewed_at = public.game_now(), reviewed_by = a, review_note = nullif(note, '')
     where id = c.id returning * into c;
  elsif p_decision = 'reject' then
    if char_length(note) < 5 then perform public._fail('validation', 'Please explain the rejection (5+ characters).'); end if;
    rel := public._release_hold(c, 'admin:' || a, 'Claim rejected');
    update public.reward_claims set status = 'rejected', reviewed_at = public.game_now(), reviewed_by = a, review_note = note, release_ledger_id = rel.id
     where id = c.id returning * into c;
  else
    perform public._fail('validation', 'Decision must be approve or reject.');
  end if;
  perform public._audit(a::text, 'claim.' || p_decision, c.id::text, coalesce(nullif(note, ''), '—'));
  return public._claim_json(c);
end $$;

-- ═══════════════════════════════ F · admin: players & ledger ═════════════════════════════════
create or replace function public.rpc_admin_set_player_status(p_player uuid, p_status text, p_reason text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare a uuid := public._require_admin(); t public.profiles;
begin
  if char_length(btrim(coalesce(p_reason, ''))) < 5 then perform public._fail('validation', 'Please give a reason (5+ characters).'); end if;
  if p_status not in ('active', 'suspended') then perform public._fail('validation', 'Status must be active or suspended.'); end if;
  select * into t from public.profiles where id = p_player for update;
  if not found then perform public._fail('not_found', 'Player not found.'); end if;
  if t.id = a then perform public._fail('forbidden', 'You cannot change your own account status.'); end if;
  update public.profiles set status = p_status where id = p_player;
  perform public._audit(a::text, 'player.' || p_status, p_player::text, btrim(p_reason));
end $$;

create or replace function public.rpc_admin_set_player_verified(p_player uuid, p_verified boolean, p_reason text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare a uuid := public._require_admin();
begin
  if char_length(btrim(coalesce(p_reason, ''))) < 5 then perform public._fail('validation', 'Please give a reason (5+ characters).'); end if;
  if not exists (select 1 from public.profiles where id = p_player) then perform public._fail('not_found', 'Player not found.'); end if;
  update public.profiles set verified = p_verified, verification_requested = case when p_verified then false else verification_requested end where id = p_player;
  perform public._audit(a::text, case when p_verified then 'player.verify' else 'player.unverify' end, p_player::text, btrim(p_reason));
end $$;

create or replace function public.rpc_admin_adjust_coins(p_player uuid, p_amount bigint, p_reason text, p_key text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare a uuid := public._require_admin(); r jsonb; t public.profiles; e public.ledger_entries; why text := btrim(coalesce(p_reason, ''));
begin
  r := public._idem_get(a, p_key);
  if r is not null then return r; end if;
  select * into t from public.profiles where id = p_player;
  if not found or t.role <> 'player' then perform public._fail('validation', 'Choose a player account.'); end if;
  if char_length(why) < 8 then perform public._fail('validation', 'Adjustments need a clear reason (8+ characters).'); end if;
  if p_amount is null or p_amount = 0 or abs(p_amount) > 50000 then perform public._fail('validation', 'Amount must be a non-zero whole number up to 50,000 coins.'); end if;
  e := public._post_ledger(p_player, 'coins', p_amount, 'admin_adjustment', why, 'admin:' || a, 'adj:' || p_key);
  perform public._audit(a::text, 'coins.adjust', e.tx_ref, (case when p_amount > 0 then '+' else '' end) || p_amount || ' coins for ' || t.display_name || ': ' || why);
  return public._idem_put(a, p_key, 'adjust_coins', public._ledger_json(e) || jsonb_build_object('playerName', t.display_name));
end $$;

create or replace function public.rpc_admin_list_ledger(p_wallet text, p_player uuid, p_search text, p_limit int) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare needle text := nullif(lower(btrim(coalesce(p_search, ''))), ''); lim int := least(greatest(coalesce(p_limit, 200), 1), 1000);
begin
  perform public._require_admin();
  return coalesce((
    select jsonb_agg(s.j order by s.seq desc) from (
      select e.seq, public._ledger_json(e) || jsonb_build_object('playerName', pr.display_name) as j
        from public.ledger_entries e join public.profiles pr on pr.id = e.player_id
       where (p_wallet is null or p_wallet = 'all' or e.wallet = p_wallet)
         and (p_player is null or e.player_id = p_player)
         and (needle is null or position(needle in lower(e.tx_ref)) > 0 or position(needle in lower(e.reason)) > 0
              or position(needle in e.kind) > 0 or position(needle in lower(pr.display_name)) > 0)
       order by e.seq desc limit lim) s), '[]'::jsonb);
end $$;

-- Reversal = a NEW linked entry that cancels the original. The original row is never touched.
create or replace function public.rpc_admin_reverse_entry(p_entry uuid, p_reason text, p_key text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare a uuid := public._require_admin(); r jsonb; o public.ledger_entries; e public.ledger_entries; why text := btrim(coalesce(p_reason, ''));
begin
  r := public._idem_get(a, p_key);
  if r is not null then return r; end if;
  select * into o from public.ledger_entries where id = p_entry;
  if not found then perform public._fail('not_found', 'Transaction not found.'); end if;
  if char_length(why) < 8 then perform public._fail('validation', 'A reversal needs a clear reason (8+ characters).'); end if;
  if o.reverses_id is not null then perform public._fail('conflict', 'A reversal cannot itself be reversed.'); end if;
  if exists (select 1 from public.ledger_entries x where x.reverses_id = o.id) then perform public._fail('conflict', 'This transaction has already been reversed.'); end if;
  if o.kind in ('claim_hold', 'claim_release') then perform public._fail('conflict', 'Claim holds are released by rejecting or cancelling the claim.'); end if;
  if o.wallet = 'reward' and o.kind <> 'reward_allocation' then perform public._fail('conflict', 'Only a reward allocation can be reversed.'); end if;
  e := public._post_ledger(o.player_id, o.wallet, -o.amount, 'reversal', 'Reversal of ' || o.tx_ref || ': ' || why, 'admin:' || a, 'reverse:' || o.id, o.id);
  perform public._audit(a::text, 'ledger.reverse', o.tx_ref, why || ' (new entry ' || e.tx_ref || ')');
  return public._idem_put(a, p_key, 'reverse_entry', public._ledger_json(e));
end $$;

-- ═══════════════════════════════ G · admin: finance records ══════════════════════════════════
create or replace function public._pool_locked(per text) returns boolean
language sql stable as $$ select exists (select 1 from public.reward_pools where period = per and status in ('funded', 'allocated', 'closed')) $$;

create or replace function public.rpc_admin_add_finance(p_kind text, p_period text, p_amount bigint, p_status text, p_description text, p_reference text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare a uuid := public._require_admin(); f public.finance_records;
begin
  if not public._period_ok(p_period) then perform public._fail('validation', 'Period must look like 2026-12.'); end if;
  if p_amount is null or p_amount <= 0 then perform public._fail('validation', 'Amount must be a positive whole number of centavos.'); end if;
  if p_kind not in ('revenue', 'refund', 'tax', 'processing_fee', 'direct_cost', 'operating_expense') then perform public._fail('validation', 'Unknown record type.'); end if;
  if p_status not in ('collected', 'pending') then perform public._fail('validation', 'New records must be collected or pending.'); end if;
  if char_length(btrim(coalesce(p_description, ''))) = 0 then perform public._fail('validation', 'Add a short description.'); end if;
  if public._pool_locked(p_period) then perform public._fail('conflict', 'The ' || p_period || ' reward pool is already funded; its financial records are locked.'); end if;
  insert into public.finance_records (kind, period, amount_centavos, status, description, reference, recorded_by, created_at)
    values (p_kind, p_period, p_amount, p_status, btrim(p_description), btrim(coalesce(p_reference, '')), a, public.game_now()) returning * into f;
  perform public._audit(a::text, 'finance.add', f.id::text, f.kind || ' ' || f.amount_centavos || ' centavos for ' || f.period || ' (' || f.status || ')');
  return public._finance_json(f);
end $$;

create or replace function public.rpc_admin_settle_finance(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare a uuid := public._require_admin(); f public.finance_records;
begin
  select * into f from public.finance_records where id = p_id for update;
  if not found then perform public._fail('not_found', 'Record not found.'); end if;
  if f.status <> 'pending' then perform public._fail('validation', 'Only pending records can be marked collected.'); end if;
  if public._pool_locked(f.period) then perform public._fail('conflict', 'This period is locked.'); end if;
  update public.finance_records set status = 'collected' where id = p_id returning * into f;
  perform public._audit(a::text, 'finance.settle', p_id::text, 'Marked as collected');
  return public._finance_json(f);
end $$;

create or replace function public.rpc_admin_void_finance(p_id uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare a uuid := public._require_admin(); f public.finance_records; why text := btrim(coalesce(p_reason, ''));
begin
  select * into f from public.finance_records where id = p_id for update;
  if not found then perform public._fail('not_found', 'Record not found.'); end if;
  if f.status = 'void' then perform public._fail('validation', 'Already void.'); end if;
  if char_length(why) < 5 then perform public._fail('validation', 'Please give a reason (5+ characters).'); end if;
  if public._pool_locked(f.period) then perform public._fail('conflict', 'This period is locked.'); end if;
  update public.finance_records set status = 'void', voided_reason = why where id = p_id returning * into f;
  perform public._audit(a::text, 'finance.void', p_id::text, why);
  return public._finance_json(f);
end $$;

create or replace function public.rpc_admin_list_finance(p_period text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public._require_admin();
  return coalesce((select jsonb_agg(public._finance_json(f) order by f.created_at desc, f.id) from public.finance_records f where p_period is null or f.period = p_period), '[]'::jsonb);
end $$;

-- ═══════════════════════════════ H · admin: reward pool lifecycle ════════════════════════════
create or replace function public._admin_pool_json(per text) returns jsonb
language plpgsql stable as $$
declare p public.reward_pools; got boolean; fin jsonb := public._finance_summary(per); alloc bigint; live boolean;
begin
  select * into p from public.reward_pools where period = per; got := found;
  if not got then
    return jsonb_build_object('period', per, 'created', false, 'status', 'draft', 'maxPoolCentavos', (fin->>'maxPool')::bigint, 'approvedCentavos', 0,
      'fundedCentavos', 0, 'allocatedCentavos', 0, 'unallocatedCentavos', 0, 'approvedBy', null, 'approvedAt', null, 'fundedAt', null, 'fundingRef', null,
      'allocatedAt', null, 'eligiblePlayers', null, 'totalPoints', null, 'formula', public._formula_json(), 'isDemo', false, 'finance', fin);
  end if;
  alloc := public._allocated_total(per);
  live := p.status in ('funded', 'allocated', 'closed');
  return jsonb_build_object('period', per, 'created', true, 'status', p.status, 'maxPoolCentavos', p.max_pool_centavos, 'approvedCentavos', p.approved_centavos,
    'fundedCentavos', p.funded_centavos, 'allocatedCentavos', alloc, 'unallocatedCentavos', case when live then p.funded_centavos - alloc else 0 end,
    'approvedBy', p.approved_by, 'approvedAt', p.approved_at, 'fundedAt', p.funded_at, 'fundingRef', p.funding_ref, 'allocatedAt', p.allocated_at,
    'eligiblePlayers', p.eligible_players, 'totalPoints', p.total_points, 'formula', public._formula_json(), 'isDemo', false, 'finance', fin);
end $$;

create or replace function public.rpc_admin_list_pools() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare cur text := public.manila_period(public.game_now()); prev text := public.manila_period(public._period_start(public.manila_period(public.game_now())) - interval '1 second');
begin
  perform public._require_admin();
  return coalesce((select jsonb_agg(public._admin_pool_json(x.period) order by x.period desc)
    from (select cur as period union select prev union select period from public.reward_pools) x), '[]'::jsonb);
end $$;

-- Create (or refresh) the DRAFT for a period. Never approves or funds anything.
create or replace function public._propose_pool(per text, actor text) returns void
language plpgsql as $$
declare p public.reward_pools; fin jsonb := public._finance_summary(per);
begin
  if not public._period_ok(per) then perform public._fail('validation', 'Period must look like 2026-12.'); end if;
  if per > public.manila_period(public.game_now()) then perform public._fail('validation', 'You can’t create a pool for a future period.'); end if;
  perform pg_advisory_xact_lock(hashtextextended('pool:' || per, 0));
  select * into p from public.reward_pools where period = per for update;
  if found and p.status <> 'draft' then perform public._fail('conflict', 'The ' || per || ' pool is already ' || p.status || '.'); end if;
  if not found then insert into public.reward_pools (period, max_pool_centavos, created_at) values (per, (fin->>'maxPool')::bigint, public.game_now());
  else update public.reward_pools set max_pool_centavos = (fin->>'maxPool')::bigint where period = per; end if;
  perform public._audit(actor, 'pool.propose', per, 'Eligible net revenue ' || (fin->>'eligibleNetRevenue') || ' → maximum pool ' || (fin->>'maxPool') || ' centavos (20% cap)');
end $$;

create or replace function public.rpc_admin_propose_pool(p_period text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare a uuid := public._require_admin();
begin
  perform public._propose_pool(p_period, a::text);
  return public._admin_pool_json(p_period);
end $$;

-- For the scheduled monthly job (service role only). Creates the draft and stops. A human approves and funds.
create or replace function public.job_create_draft_pool(p_period text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if exists (select 1 from public.reward_pools where period = p_period and status <> 'draft') then
    return public._admin_pool_json(p_period);   -- already past draft: leave it alone
  end if;
  perform public._propose_pool(p_period, 'system:monthly-pool-job');
  return public._admin_pool_json(p_period);
end $$;

create or replace function public.rpc_admin_approve_pool(p_period text, p_amount bigint) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare a uuid := public._require_admin(); p public.reward_pools; fin jsonb; mx bigint;
begin
  perform pg_advisory_xact_lock(hashtextextended('pool:' || p_period, 0));
  select * into p from public.reward_pools where period = p_period for update;
  if not found then perform public._fail('not_found', 'Create the pool first.'); end if;
  if p.status <> 'draft' then perform public._fail('validation', 'Only a draft pool can be approved (this one is ' || p.status || ').'); end if;
  if p_amount is null or p_amount < 0 then perform public._fail('validation', 'Approved amount must be a non-negative whole number of centavos.'); end if;
  fin := public._finance_summary(p_period);   -- recompute: revenue records may have changed since the draft
  mx := (fin->>'maxPool')::bigint;
  if p_amount > mx then perform public._fail('validation', 'Approved amount cannot exceed 20 % of eligible net revenue for the period.'); end if;
  update public.reward_pools set max_pool_centavos = mx, approved_centavos = p_amount, status = 'approved', approved_by = a, approved_at = public.game_now() where period = p_period;
  perform public._audit(a::text, 'pool.approve', p_period, 'Approved ' || p_amount || ' centavos (max ' || mx || ')');
  return public._admin_pool_json(p_period);
end $$;

-- Recording funding means an admin confirms the money has been set aside; the reference is kept for the audit trail.
create or replace function public.rpc_admin_fund_pool(p_period text, p_amount bigint, p_ref text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare a uuid := public._require_admin(); p public.reward_pools; ref text := btrim(coalesce(p_ref, ''));
begin
  perform pg_advisory_xact_lock(hashtextextended('pool:' || p_period, 0));
  select * into p from public.reward_pools where period = p_period for update;
  if not found then perform public._fail('not_found', 'Pool not found.'); end if;
  if char_length(ref) < 3 then perform public._fail('validation', 'Enter the funding reference (e.g. transfer or ledger reference).'); end if;
  if p.status <> 'approved' then perform public._fail('validation', 'Only an approved pool can be funded (this one is ' || p.status || ').'); end if;
  if p_amount is null or p_amount <= 0 then perform public._fail('validation', 'Funded amount must be greater than zero.'); end if;
  if p_amount > p.approved_centavos then perform public._fail('validation', 'Funded amount cannot exceed the approved amount.'); end if;
  update public.reward_pools set funded_centavos = p_amount, status = 'funded', funded_at = public.game_now(), funding_ref = ref where period = p_period;
  perform public._audit(a::text, 'pool.fund', p_period, 'Funded ' || p_amount || ' centavos, ref ' || ref);
  return public._admin_pool_json(p_period);
end $$;

-- Players who qualify for a period's pool: active accounts with at least the minimum VERIFIED activity points.
-- Purchases, membership and animal count never add points, so they cannot appear here.
create or replace function public._eligible_points(per text) returns table (player_id uuid, points bigint)
language sql stable as $$
  select pr.id, sum(ev.points)::bigint
    from public.profiles pr join public.activity_events ev on ev.player_id = pr.id and ev.period = per
   where pr.role = 'player' and pr.status = 'active'
   group by pr.id
  having sum(ev.points) >= public._rule('min_points_for_reward') and sum(ev.points) > 0
$$;

-- Pro-rata by verified activity points. Mirrors computeAllocations() in supabase/functions/_shared/rewards.ts:
--   eligible = active players with >= min points; share = floor(funded × points / total); capped per player; ordered by id.
create or replace function public.rpc_admin_run_allocation(p_period text, p_key text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a uuid := public._require_admin(); r jsonb; p public.reward_pools;
  total bigint; n int; cap_each bigint; raw bigint; amt bigint; allocated bigint := 0; line record; e public.ledger_entries;
begin
  r := public._idem_get(a, p_key);
  if r is not null then return r; end if;
  perform pg_advisory_xact_lock(hashtextextended('pool:' || p_period, 0));
  select * into p from public.reward_pools where period = p_period for update;
  if not found then perform public._fail('not_found', 'Pool not found.'); end if;
  if p.status <> 'funded' then perform public._fail('conflict', 'Rewards can only be allocated from a pool that has been funded.'); end if;
  if p.funded_centavos <= 0 then perform public._fail('conflict', 'The funded amount is zero — nothing to allocate.'); end if;
  if public.game_now() < public._period_end(p_period) then perform public._fail('conflict', 'The distribution period has not ended yet; points are not final.'); end if;

  select coalesce(sum(t.points), 0), count(*) into total, n from public._eligible_points(p_period) t;
  cap_each := (p.funded_centavos * public._rule('max_share_bps')) / 10000;

  if total > 0 then
    for line in select * from public._eligible_points(p_period) order by player_id loop
      raw := floor(p.funded_centavos::numeric * line.points / total)::bigint;
      amt := least(raw, cap_each);
      continue when amt <= 0;
      e := public._post_ledger(line.player_id, 'reward', amt, 'reward_allocation',
             'Monthly reward pool ' || p_period || ' — ' || line.points || ' verified activity points', 'admin:' || a, 'alloc:' || p_period);
      insert into public.reward_allocations (period, player_id, points, share_bps, amount_centavos, capped, ledger_id, created_at)
        values (p_period, line.player_id, line.points, floor(line.points::numeric * 10000 / total)::int, amt, amt < raw, e.id, public.game_now());
      allocated := allocated + amt;
    end loop;
  end if;
  if allocated > p.funded_centavos then raise exception 'Invariant violated: allocations exceed the funded amount'; end if;

  update public.reward_pools set status = 'allocated', allocated_at = public.game_now(), eligible_players = n, total_points = total where period = p_period;
  perform public._audit(a::text, 'pool.allocate', p_period, 'Allocated ' || allocated || ' of ' || p.funded_centavos || ' centavos to ' || n || ' players (unallocated ' || (p.funded_centavos - allocated) || ')');
  return public._idem_put(a, p_key, 'run_allocation', public._admin_pool_json(p_period));
end $$;

create or replace function public.rpc_admin_close_pool(p_period text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare a uuid := public._require_admin(); p public.reward_pools;
begin
  select * into p from public.reward_pools where period = p_period for update;
  if not found or p.status <> 'allocated' then perform public._fail('conflict', 'Only an allocated pool can be closed.'); end if;
  update public.reward_pools set status = 'closed' where period = p_period;
  perform public._audit(a::text, 'pool.close', p_period, 'Pool closed');
  return public._admin_pool_json(p_period);
end $$;

create or replace function public.rpc_admin_cancel_pool(p_period text, p_reason text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare a uuid := public._require_admin(); p public.reward_pools; why text := btrim(coalesce(p_reason, ''));
begin
  select * into p from public.reward_pools where period = p_period for update;
  if not found or p.status not in ('draft', 'approved') then perform public._fail('conflict', 'Only a draft or approved (unfunded) pool can be cancelled.'); end if;
  if char_length(why) < 5 then perform public._fail('validation', 'Please give a reason.'); end if;
  update public.reward_pools set status = 'cancelled' where period = p_period;
  perform public._audit(a::text, 'pool.cancel', p_period, why);
  return public._admin_pool_json(p_period);
end $$;

create or replace function public.rpc_admin_list_allocations(p_period text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public._require_admin();
  return coalesce((select jsonb_agg(public._alloc_json(a) order by a.amount_centavos desc, a.player_id) from public.reward_allocations a where a.period = p_period), '[]'::jsonb);
end $$;

create or replace function public.rpc_admin_list_claims() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public._require_admin();
  return coalesce((select jsonb_agg(public._claim_json(c) order by c.submitted_at desc) from public.reward_claims c), '[]'::jsonb);
end $$;

-- ═══════════════════════════════ I · admin: catalogue (animals, products, quests) ═════════════
-- Players never write these tables. The `def` / row values come from the admin UI and are validated again here.
create or replace function public.rpc_admin_upsert_animal(p_def jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare a uuid := public._require_admin(); k text; existed boolean; coin int; minlvl int; v numeric;
begin
  if p_def->>'id' is null or p_def->>'id' !~ '^[a-z0-9-]{2,40}$' then perform public._fail('validation', 'Animal id must be 2–40 lowercase letters, numbers or dashes.'); end if;
  if char_length(btrim(coalesce(p_def->>'name', ''))) < 2 then perform public._fail('validation', 'Give the animal a name.'); end if;
  if coalesce(p_def->>'rarity', '') not in ('common', 'uncommon', 'rare', 'epic', 'legendary') then perform public._fail('validation', 'Unknown rarity.'); end if;
  foreach k in array array['vitality', 'agility', 'charm', 'curiosity'] loop
    v := (p_def->'baseStats'->>k)::numeric;
    if v is null or v < 0 or v > 30 then perform public._fail('validation', 'Stat ' || k || ' is out of range.'); end if;
    v := (p_def->'growth'->>k)::numeric;
    if v is null or v < 0 or v > 3 then perform public._fail('validation', 'Stat ' || k || ' is out of range.'); end if;
  end loop;
  v := (p_def->'acquisition'->>'coinPrice')::numeric;
  if v is null or v <> trunc(v) or v < 0 or v > 1000000 then perform public._fail('validation', 'Coin price must be a whole number (0–1,000,000).'); end if;
  coin := v::int;
  v := (p_def->'acquisition'->>'minPlayerLevel')::numeric;
  if v is null or v <> trunc(v) or v < 1 or v > 50 then perform public._fail('validation', 'Minimum level must be 1–50.'); end if;
  minlvl := v::int;
  existed := exists (select 1 from public.animals where id = p_def->>'id');
  insert into public.animals (id, name, rarity, coin_price, min_player_level, starter, active, base_stats, growth, def)
    values (p_def->>'id', btrim(p_def->>'name'), p_def->>'rarity', coin, minlvl, coalesce((p_def->'acquisition'->>'starter')::boolean, false),
            coalesce((p_def->>'active')::boolean, true), p_def->'baseStats', p_def->'growth', p_def)
  on conflict (id) do update set name = excluded.name, rarity = excluded.rarity, coin_price = excluded.coin_price, min_player_level = excluded.min_player_level,
    starter = excluded.starter, active = excluded.active, base_stats = excluded.base_stats, growth = excluded.growth, def = excluded.def;
  perform public._audit(a::text, case when existed then 'catalog.animal.update' else 'catalog.animal.add' end, p_def->>'id',
    (p_def->>'name') || ' · ' || (p_def->>'rarity') || ' · ' || coin || ' coins');
  return p_def;
end $$;

create or replace function public.rpc_admin_upsert_product(p_def jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare a uuid := public._require_admin(); g jsonb; existed boolean; peso int; coin int; ok boolean; v numeric;
begin
  if p_def->>'id' is null or p_def->>'id' !~ '^[a-z0-9-]{2,60}$' then perform public._fail('validation', 'Product id must be lowercase letters, numbers or dashes.'); end if;
  if char_length(btrim(coalesce(p_def->>'name', ''))) < 2 then perform public._fail('validation', 'Give the product a name.'); end if;
  if coalesce(p_def->>'type', '') not in ('animal', 'bundle', 'cosmetic', 'cosmetic_bundle', 'decor', 'membership') then perform public._fail('validation', 'Unknown product type.'); end if;
  if jsonb_typeof(p_def->'pesoCentavos') = 'number' then
    v := (p_def->>'pesoCentavos')::numeric;
    if v <> trunc(v) or v < 0 or v > 99900 then perform public._fail('validation', 'Peso price must be between ₱0 and ₱999.'); end if;
    peso := v::int;
  end if;
  if jsonb_typeof(p_def->'coinPrice') = 'number' then
    v := (p_def->>'coinPrice')::numeric;
    if v <> trunc(v) or v < 0 or v > 1000000 then perform public._fail('validation', 'Coin price must be a whole number.'); end if;
    coin := v::int;
  end if;
  if peso is null and coin is null then perform public._fail('validation', 'Set a peso price, a coin price, or both.'); end if;
  if jsonb_typeof(coalesce(p_def->'grants', '[]'::jsonb)) <> 'array' then perform public._fail('validation', 'Grants must be a list.'); end if;
  for g in select * from jsonb_array_elements(coalesce(p_def->'grants', '[]'::jsonb)) loop
    ok := case g->>'kind'
            when 'animal' then exists (select 1 from public.animals where id = g->>'id')
            when 'cosmetic' then exists (select 1 from public.cosmetics where id = g->>'id')
            when 'decor' then exists (select 1 from public.decor_packs where id = g->>'id')
            else false end;
    if not ok then perform public._fail('validation', 'Unknown item in grants: ' || coalesce(g->>'kind', '?') || ' ' || coalesce(g->>'id', '?') || '.'); end if;
  end loop;
  existed := exists (select 1 from public.products where id = p_def->>'id');
  insert into public.products (id, type, name, description, peso_centavos, coin_price, grants, badge, active, sort_order)
    values (p_def->>'id', p_def->>'type', btrim(p_def->>'name'), coalesce(p_def->>'description', ''), peso, coin, coalesce(p_def->'grants', '[]'::jsonb),
            nullif(p_def->>'badge', ''), coalesce((p_def->>'active')::boolean, true),
            coalesce((p_def->>'sortOrder')::int, (select coalesce(max(sort_order), 0) + 1 from public.products)))
  on conflict (id) do update set type = excluded.type, name = excluded.name, description = excluded.description, peso_centavos = excluded.peso_centavos,
    coin_price = excluded.coin_price, grants = excluded.grants, badge = excluded.badge, active = excluded.active;
  perform public._audit(a::text, case when existed then 'catalog.product.update' else 'catalog.product.add' end, p_def->>'id',
    (p_def->>'name') || ' · ₱' || coalesce((peso / 100.0)::text, '—') || ' · ' || coalesce(coin::text, '—') || ' coins');
  return p_def;
end $$;

create or replace function public.rpc_admin_upsert_quest(p_def jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare a uuid := public._require_admin(); existed boolean; cad text := p_def->>'cadence'; pts int := coalesce((p_def->>'rewardPoints')::int, 0);
begin
  if p_def->>'id' is null or p_def->>'id' !~ '^[a-z0-9-]{2,40}$' then perform public._fail('validation', 'Quest id must be 2–40 lowercase letters, numbers or dashes.'); end if;
  if char_length(btrim(coalesce(p_def->>'title', ''))) < 2 then perform public._fail('validation', 'Give the quest a title.'); end if;
  if coalesce(cad, '') not in ('daily', 'weekly', 'seasonal', 'milestone', 'plus') then perform public._fail('validation', 'Unknown cadence.'); end if;
  if coalesce(p_def->>'metric', '') not in ('checkin','checkin_days','care_feed','care_play','care_groom','care_any','care_days','explore','animals_owned','rare_owned','max_animal_level','player_level') then
    perform public._fail('validation', 'Unknown quest metric.'); end if;
  if coalesce((p_def->>'target')::int, 0) not between 1 and 1000 then perform public._fail('validation', 'Target must be 1–1000.'); end if;
  if coalesce((p_def->>'rewardCoins')::int, 0) not between 0 and 5000 or coalesce((p_def->>'rewardXp')::int, 0) not between 0 and 5000 then perform public._fail('validation', 'Coin and XP rewards must be 0–5000.'); end if;
  if pts not between 0 and 25 then perform public._fail('validation', 'Activity points must be 0–25.'); end if;
  -- FAIR PLAY: membership quests and milestones can never carry points toward the reward pool.
  if cad in ('plus', 'milestone') and pts <> 0 then perform public._fail('validation', 'Membership quests and milestones cannot award reward-pool points.'); end if;
  if nullif(p_def->>'seasonId', '') is not null and not exists (select 1 from public.seasons where id = p_def->>'seasonId') then perform public._fail('validation', 'Unknown season.'); end if;
  existed := exists (select 1 from public.quest_defs where id = p_def->>'id');
  insert into public.quest_defs (id, cadence, title, description, metric, target, reward_coins, reward_xp, reward_points, reward_item, season_id, active)
    values (p_def->>'id', cad, btrim(p_def->>'title'), coalesce(p_def->>'description', ''), p_def->>'metric', (p_def->>'target')::int,
            coalesce((p_def->>'rewardCoins')::int, 0), coalesce((p_def->>'rewardXp')::int, 0), pts,
            case when jsonb_typeof(p_def->'rewardItem') = 'object' then p_def->'rewardItem' end, nullif(p_def->>'seasonId', ''), coalesce((p_def->>'active')::boolean, true))
  on conflict (id) do update set cadence = excluded.cadence, title = excluded.title, description = excluded.description, metric = excluded.metric, target = excluded.target,
    reward_coins = excluded.reward_coins, reward_xp = excluded.reward_xp, reward_points = excluded.reward_points, reward_item = excluded.reward_item,
    season_id = excluded.season_id, active = excluded.active;
  perform public._audit(a::text, case when existed then 'quest.update' else 'quest.add' end, p_def->>'id',
    (p_def->>'title') || ' · ' || coalesce((p_def->>'rewardCoins')::int, 0) || ' coins · ' || pts || ' points');
  return p_def;
end $$;

-- ═══════════════════════════════ J · admin: overview, players, memberships, report, audit ════
create or replace function public.rpc_admin_overview() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare per text := public.manila_period(public.game_now());
begin
  perform public._require_admin();
  return jsonb_build_object(
    'players', (select count(*) from public.profiles where role = 'player'),
    'activePlayers7d', (select count(*) from public.profiles where role = 'player' and last_active_at >= public.game_now() - interval '7 days'),
    'coinsInCirculation', (select coalesce(sum(l.amount), 0)::bigint from public.ledger_entries l join public.profiles p on p.id = l.player_id where l.wallet = 'coins' and l.status = 'posted' and p.role = 'player'),
    'coinTransactions', (select count(*) from public.ledger_entries where wallet = 'coins'),
    'rewardPoolOpen', (select count(*) from public.reward_pools where status in ('draft', 'approved', 'funded')),
    'claimsAwaitingReview', (select count(*) from public.reward_claims where status = 'submitted'),
    'plusMembers', (select count(*) from public.memberships m join public.profiles p on p.id = m.player_id where p.role = 'player' and m.active and m.renews_at > public.game_now()),
    'currentPeriod', per, 'currentFinance', public._finance_summary(per), 'isDemo', false);
end $$;

create or replace function public.rpc_admin_list_players(p_search text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare per text := public.manila_period(public.game_now()); needle text := nullif(lower(btrim(coalesce(p_search, ''))), '');
begin
  perform public._require_admin();
  return coalesce((
    select jsonb_agg(public._profile_json(p.id) || jsonb_build_object(
        'email', u.email, 'coins', public._ledger_balance(p.id, 'coins'), 'rewardAvailableCentavos', public._ledger_balance(p.id, 'reward'),
        'pointsThisPeriod', public._points_in_period(p.id, per), 'animalsOwned', (select count(*) from public.owned_animals o where o.player_id = p.id),
        'lastActiveAt', p.last_active_at, 'isDemo', p.is_demo) order by p.created_at, p.id)
      from public.profiles p left join auth.users u on u.id = p.id
     where p.role = 'player'
       and (needle is null or position(needle in lower(p.display_name)) > 0 or position(needle in p.id::text) > 0 or position(needle in lower(coalesce(u.email, ''))) > 0)),
    '[]'::jsonb);
end $$;

create or replace function public.rpc_admin_list_memberships() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public._require_admin();
  return coalesce((
    select jsonb_agg(jsonb_build_object('playerId', p.id, 'displayName', p.display_name, 'active', (m.active and m.renews_at > public.game_now()),
             'startedAt', m.started_at, 'renewsAt', m.renews_at, 'cancelAtPeriodEnd', m.cancel_at_period_end, 'isDemo', p.is_demo) order by m.started_at desc nulls last)
      from public.memberships m join public.profiles p on p.id = m.player_id
     where p.role = 'player' and (m.active or m.started_at is not null)), '[]'::jsonb);
end $$;

create or replace function public.rpc_admin_monthly_report(p_period text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare t0 timestamptz; t1 timestamptz; bytype jsonb; cnt int; issued bigint; spent bigint;
begin
  perform public._require_admin();
  if not public._period_ok(p_period) then perform public._fail('validation', 'Period must look like 2026-12.'); end if;
  t0 := public._period_start(p_period); t1 := public._period_end(p_period);
  select count(*) into cnt from public.orders where created_at >= t0 and created_at < t1;
  select coalesce(jsonb_agg(jsonb_build_object('type', x.type, 'count', x.c) order by x.c desc, x.type), '[]'::jsonb) into bytype from (
    select case when o.product_id like 'animal:%' then 'animal (coins)' when o.product_id like 'membership:%' then 'membership' else coalesce(pr.type, 'other') end as type, count(*) as c
      from public.orders o left join public.products pr on pr.id = o.product_id
     where o.created_at >= t0 and o.created_at < t1 group by 1) x;
  select coalesce(sum(amount) filter (where amount > 0), 0)::bigint, coalesce(-sum(amount) filter (where amount < 0), 0)::bigint into issued, spent
    from public.ledger_entries where wallet = 'coins' and created_at >= t0 and created_at < t1;
  return jsonb_build_object('period', p_period, 'finance', public._finance_summary(p_period),
    'pool', case when exists (select 1 from public.reward_pools where period = p_period) then public._admin_pool_json(p_period) else null end,
    'purchases', jsonb_build_object('count', cnt, 'byType', bytype), 'coinsIssued', issued, 'coinsSpent', spent,
    'newPlayers', (select count(*) from public.profiles where role = 'player' and created_at >= t0 and created_at < t1),
    'activePlayers', (select count(distinct player_id) from public.activity_events where period = p_period and points > 0),
    'plusMembers', (select count(*) from public.memberships m join public.profiles p on p.id = m.player_id where p.role = 'player' and m.active and m.renews_at > public.game_now()),
    'isDemo', false);
end $$;

create or replace function public.rpc_admin_list_audit() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public._require_admin();
  return coalesce((select jsonb_agg(jsonb_build_object('id', s.id::text, 'at', s.at, 'actor', s.actor, 'action', s.action, 'target', s.target, 'detail', s.detail) order by s.id desc)
    from (select * from public.audit_log order by id desc limit 300) s), '[]'::jsonb);
end $$;

-- ═══════════════════════════════ K · auth trigger & privileges ═══════════════════════════════
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- Nothing is callable by default. Players and admins reach the database ONLY through the rpc_* functions
-- (each re-checks auth.uid() / is_admin() itself). Scheduled jobs use the two service-role functions.
revoke execute on all functions in schema public from public, anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;   -- future functions start locked too

do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname like 'rpc\_%' loop
    execute format('grant execute on function %s to authenticated', f.sig);
  end loop;
end $$;
grant execute on function public.is_admin() to authenticated;          -- used inside row-level-security policies
grant execute on function public.ensure_daily_quests(date) to service_role;
grant execute on function public.job_create_draft_pool(text) to service_role;
