-- Integrity rules enforced by the database itself, so no application bug (or admin client) can break them.

-- ── generic "append only" guard ───────────────────────────────────────────────────────────
create or replace function public.forbid_change() returns trigger
language plpgsql as $$
begin
  raise exception '% is append-only: % is not allowed. Post a new, linked entry instead.', tg_table_name, tg_op
    using errcode = 'restrict_violation';
end $$;

-- ═════════════════════════════════ LEDGER ═════════════════════════════════════════════════
create trigger ledger_no_update before update on public.ledger_entries for each row execute function public.forbid_change();
create trigger ledger_no_delete before delete on public.ledger_entries for each row execute function public.forbid_change();
create trigger ledger_no_truncate before truncate on public.ledger_entries for each statement execute function public.forbid_change();

-- On insert the database (not the caller) fixes the reference and the running balance, serialises
-- concurrent postings for the same wallet, and refuses to go below zero.
create or replace function public.ledger_before_insert() returns trigger
language plpgsql as $$
declare
  before_bal bigint;
  orig       public.ledger_entries;
begin
  perform pg_advisory_xact_lock(hashtextextended('ledger:' || new.player_id::text || ':' || new.wallet, 0));

  select coalesce(sum(amount), 0) into before_bal
    from public.ledger_entries where player_id = new.player_id and wallet = new.wallet and status = 'posted';

  if new.status = 'posted' and before_bal + new.amount < 0 then
    raise exception 'Not enough %.', case new.wallet when 'coins' then 'Game Coins' else 'Reward Balance' end
      using errcode = 'check_violation';
  end if;

  if new.reverses_id is not null then
    select * into orig from public.ledger_entries where id = new.reverses_id;
    if not found then raise exception 'Reversal target does not exist.'; end if;
    if orig.wallet <> new.wallet or orig.player_id <> new.player_id or orig.amount <> -new.amount then
      raise exception 'A reversal must exactly cancel the original entry (same player, wallet, opposite amount).';
    end if;
  end if;

  new.balance_after := case when new.status = 'posted' then before_bal + new.amount else before_bal end;
  new.tx_ref := case new.wallet when 'coins' then 'GC' else 'RW' end
                || '-' || to_char(public.manila_day(new.created_at), 'YYYYMMDD') || '-' || lpad(new.seq::text, 6, '0');
  return new;
end $$;
create trigger ledger_before_insert before insert on public.ledger_entries for each row execute function public.ledger_before_insert();

-- Derived balances: the ledger is the only source of truth.
create or replace view public.wallet_balances with (security_invoker = true) as
  select player_id,
         coalesce(sum(amount) filter (where wallet = 'coins'  and status = 'posted'), 0)::bigint as coins,
         coalesce(sum(amount) filter (where wallet = 'reward' and status = 'posted'), 0)::bigint as reward_centavos
    from public.ledger_entries group by player_id;

-- Reversed entries (an entry is "reversed" once another entry points at it).
create or replace view public.ledger_view with (security_invoker = true) as
  select e.*, case when exists (select 1 from public.ledger_entries r where r.reverses_id = e.id) then 'reversed' else e.status end as effective_status
    from public.ledger_entries e;

-- ═════════════════════════════════ AUDIT / ACTIVITY ═══════════════════════════════════════
create trigger audit_no_update before update on public.audit_log for each row execute function public.forbid_change();
create trigger audit_no_delete before delete on public.audit_log for each row execute function public.forbid_change();
create trigger events_no_update before update on public.activity_events for each row execute function public.forbid_change();
create trigger events_no_delete before delete on public.activity_events for each row execute function public.forbid_change();
create trigger allocations_no_update before update on public.reward_allocations for each row execute function public.forbid_change();
create trigger allocations_no_delete before delete on public.reward_allocations for each row execute function public.forbid_change();
create trigger orders_no_delete before delete on public.orders for each row execute function public.forbid_change();

-- ═════════════════════════════════ REWARD POOLS ═══════════════════════════════════════════
create trigger pools_no_delete before delete on public.reward_pools for each row execute function public.forbid_change();

create or replace function public.pool_before_update() returns trigger
language plpgsql as $$
begin
  if new.period <> old.period then raise exception 'A pool period cannot change.'; end if;
  if new.status <> old.status then
    if not ((old.status, new.status) in (('draft','approved'),('draft','cancelled'),('approved','funded'),('approved','cancelled'),('funded','allocated'),('allocated','closed'))) then
      raise exception 'Illegal pool transition % → %.', old.status, new.status using errcode = 'check_violation';
    end if;
  end if;
  -- Once money is in, the money figures are frozen.
  if old.status in ('funded','allocated','closed') and (
       new.approved_centavos <> old.approved_centavos or new.funded_centavos <> old.funded_centavos or new.max_pool_centavos <> old.max_pool_centavos) then
    raise exception 'A funded pool''s amounts cannot be changed.' using errcode = 'check_violation';
  end if;
  if old.status in ('closed','cancelled') then raise exception 'A % pool cannot be changed.', old.status; end if;
  return new;
end $$;
create trigger pool_before_update before update on public.reward_pools for each row execute function public.pool_before_update();

-- Allocations may only be written while the pool is funded, and their sum can never exceed the funded amount.
create or replace function public.allocation_after_insert() returns trigger
language plpgsql as $$
declare p public.reward_pools; total bigint; l public.ledger_entries;
begin
  select * into p from public.reward_pools where period = new.period for update;
  if p.status <> 'funded' then raise exception 'Rewards can only be allocated from a funded pool (this one is %).', p.status using errcode = 'check_violation'; end if;
  select coalesce(sum(amount_centavos), 0) into total from public.reward_allocations where period = new.period;
  if total > p.funded_centavos then
    raise exception 'Allocations (%) would exceed the funded amount (%).', total, p.funded_centavos using errcode = 'check_violation';
  end if;
  select * into l from public.ledger_entries where id = new.ledger_id;
  if l.wallet <> 'reward' or l.kind <> 'reward_allocation' or l.amount <> new.amount_centavos or l.player_id <> new.player_id then
    raise exception 'The ledger entry does not match this allocation.' using errcode = 'check_violation';
  end if;
  return null;
end $$;
create constraint trigger allocation_after_insert after insert on public.reward_allocations
  for each row execute function public.allocation_after_insert();

-- ═════════════════════════════════ CLAIMS (no payouts until switched on) ══════════════════════
create or replace function public.claim_guard() returns trigger
language plpgsql as $$
declare payouts boolean;
begin
  select bool_value into payouts from public.platform_flags where key = 'payouts_enabled';
  if tg_op = 'DELETE' then raise exception 'Claims cannot be deleted.'; end if;
  if (new.status = 'paid' or new.payout_status = 'paid') and not coalesce(payouts, false) then
    raise exception 'Payout processing is not enabled. A claim cannot be marked paid.' using errcode = 'check_violation';
  end if;
  if tg_op = 'UPDATE' then
    if new.amount_centavos <> old.amount_centavos or new.player_id <> old.player_id or new.hold_ledger_id <> old.hold_ledger_id then
      raise exception 'A claim''s amount and owner cannot change.';
    end if;
    if new.status <> old.status and not ((old.status, new.status) in (('submitted','approved'),('submitted','rejected'),('submitted','cancelled'),('approved','paid'))) then
      raise exception 'Illegal claim transition % → %.', old.status, new.status using errcode = 'check_violation';
    end if;
  end if;
  return new;
end $$;
create trigger claim_guard before insert or update or delete on public.reward_claims for each row execute function public.claim_guard();

-- ═════════════════════════════════ FINANCE RECORDS ════════════════════════════════════════
create or replace function public.finance_guard() returns trigger
language plpgsql as $$
declare p public.reward_pools;
begin
  if tg_op = 'DELETE' then raise exception 'Finance records are never deleted. Void them with a reason.' using errcode = 'restrict_violation'; end if;
  select * into p from public.reward_pools where period = new.period;
  if found and p.status in ('funded','allocated','closed') then
    raise exception 'The % reward pool is already %; its financial records are locked.', new.period, p.status using errcode = 'restrict_violation';
  end if;
  if tg_op = 'UPDATE' then
    if new.kind <> old.kind or new.period <> old.period or new.amount_centavos <> old.amount_centavos
       or new.description <> old.description or new.created_at <> old.created_at or new.recorded_by is distinct from old.recorded_by then
      raise exception 'Only a record''s status can change (settle or void).';
    end if;
    if new.status <> old.status and not ((old.status, new.status) in (('pending','collected'),('pending','void'),('collected','void'))) then
      raise exception 'Illegal finance status change % → %.', old.status, new.status;
    end if;
    if new.status = 'void' and char_length(btrim(coalesce(new.voided_reason, ''))) < 5 then
      raise exception 'Voiding needs a reason (5+ characters).';
    end if;
  end if;
  return new;
end $$;
create trigger finance_guard before insert or update or delete on public.finance_records for each row execute function public.finance_guard();
