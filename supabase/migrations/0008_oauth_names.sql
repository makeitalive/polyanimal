-- Sign-in with Google (and other OAuth providers) fills in `full_name` / `name`, not the `display_name` that the e-mail
-- sign-up form sends. Use whichever is present, so a Google player starts as "Maya Cruz" instead of "Keeper 1a2b".
-- Same rules as before: 2–24 characters, otherwise fall back to a generated name. Nothing else about the trigger changes
-- (still no role or privilege can come from sign-up metadata).
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  nm text := left(btrim(coalesce(nullif(btrim(meta->>'display_name'), ''), nullif(btrim(meta->>'full_name'), ''), nullif(btrim(meta->>'name'), ''), '')), 24);
begin
  if char_length(btrim(nm)) not between 2 and 24 then nm := 'Keeper ' || substr(new.id::text, 1, 4); end if;
  insert into public.profiles (id, display_name) values (new.id, btrim(nm));
  insert into public.ledger_entries (wallet, player_id, amount, kind, reason, created_by, created_at)
    values ('coins', new.id, public._rule('welcome_coins'), 'welcome_bonus', 'Welcome gift', 'system', public.game_now());
  return new;
end $$;
