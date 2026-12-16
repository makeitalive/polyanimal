-- Row level security. Players can READ their own data; nobody writes tables directly — every
-- change goes through the security-definer RPCs in 0005_functions.sql.

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and status = 'active')
$$;

do $$
declare t text;
begin
  foreach t in array array[
    'platform_flags','game_rules','destinations','seasons','profiles','animals','products','quest_defs','owned_animals','inventory',
    'memberships','activity_events','quest_claims','ledger_entries','reward_pools','reward_allocations','reward_claims',
    'finance_records','orders','audit_log','idempotency_keys','cosmetics','decor_packs','daily_quest_schedule'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;
revoke all on public.wallet_balances, public.ledger_view from anon, authenticated;
revoke all on sequence public.ledger_seq from anon, authenticated;

-- Public catalogue & rules (signed-in users only).
create policy read_flags on public.platform_flags for select to authenticated using (key <> 'allow_test_clock');
create policy read_rules on public.game_rules for select to authenticated using (true);
create policy read_dest on public.destinations for select to authenticated using (true);
create policy read_seasons on public.seasons for select to authenticated using (true);
create policy read_animals on public.animals for select to authenticated using (
  active or public.is_admin() or exists (select 1 from public.owned_animals o where o.player_id = auth.uid() and o.animal_id = animals.id));
create policy read_products on public.products for select to authenticated using (active or public.is_admin());
create policy read_cosmetics on public.cosmetics for select to authenticated using (true);
create policy read_decor on public.decor_packs for select to authenticated using (true);
create policy read_daily on public.daily_quest_schedule for select to authenticated using (true);
create policy read_quests on public.quest_defs for select to authenticated using (active or public.is_admin());

-- Own data (or admin).
create policy own_profile on public.profiles for select to authenticated using (id = auth.uid() or public.is_admin());
create policy own_owned on public.owned_animals for select to authenticated using (player_id = auth.uid() or public.is_admin());
create policy own_inventory on public.inventory for select to authenticated using (player_id = auth.uid() or public.is_admin());
create policy own_membership on public.memberships for select to authenticated using (player_id = auth.uid() or public.is_admin());
create policy own_events on public.activity_events for select to authenticated using (player_id = auth.uid() or public.is_admin());
create policy own_quest_claims on public.quest_claims for select to authenticated using (player_id = auth.uid() or public.is_admin());
create policy own_ledger on public.ledger_entries for select to authenticated using (player_id = auth.uid() or public.is_admin());
create policy own_allocations on public.reward_allocations for select to authenticated using (player_id = auth.uid() or public.is_admin());
create policy own_claims on public.reward_claims for select to authenticated using (player_id = auth.uid() or public.is_admin());
create policy own_orders on public.orders for select to authenticated using (player_id = auth.uid() or public.is_admin());

-- Admin only.
create policy admin_pools on public.reward_pools for select to authenticated using (public.is_admin());
create policy admin_finance on public.finance_records for select to authenticated using (public.is_admin());
create policy admin_audit on public.audit_log for select to authenticated using (public.is_admin());
-- idempotency_keys: no policy → no client access at all.

grant select on public.platform_flags, public.game_rules, public.destinations, public.seasons, public.profiles, public.animals,
  public.products, public.quest_defs, public.owned_animals, public.inventory, public.memberships, public.activity_events,
  public.quest_claims, public.ledger_entries, public.reward_pools, public.reward_allocations, public.reward_claims,
  public.finance_records, public.orders, public.audit_log, public.wallet_balances, public.ledger_view,
  public.cosmetics, public.decor_packs, public.daily_quest_schedule
  to authenticated;
