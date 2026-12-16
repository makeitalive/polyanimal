-- Poly Animal World — schema.
--
-- TRUST MODEL
--   • Browsers never write tables directly. Every change goes through the security-definer RPCs in
--     0005_functions.sql, which validate rules, rewards, caps and balances on the server.
--   • Money-like balances are DERIVED from the append-only ledger (0002_ledger_integrity.sql).
--   • Money is integer centavos (₱1.00 = 100). Game Coins are whole numbers. No floats for money.
--
-- Written for Supabase (auth.users / auth.uid()) and verified against PGlite with a stubbed auth schema.

-- ── helpers: game time ────────────────────────────────────────────────────────────────────
-- All game days / weeks / months use Asia/Manila (UTC+8, no DST).
create or replace function public.manila_day(ts timestamptz) returns date
language sql immutable parallel safe as $$ select ((ts at time zone 'UTC') + interval '8 hours')::date $$;

create or replace function public.manila_period(ts timestamptz) returns text
language sql immutable parallel safe as $$ select to_char(public.manila_day(ts), 'YYYY-MM') $$;

create or replace function public.manila_week_start(d date) returns date
language sql immutable parallel safe as $$ select (date_trunc('week', d::timestamp))::date $$;  -- Monday

-- ── platform flags (fail closed) ──────────────────────────────────────────────────────────
create table public.platform_flags (
  key        text primary key,
  bool_value boolean not null default false,
  note       text
);
insert into public.platform_flags (key, bool_value, note) values
  ('payments_enabled', false, 'Live payment processing. Keep false until business, legal and compliance review is complete.'),
  ('payouts_enabled',  false, 'Live cash payouts. Keep false until business, legal and compliance review is complete.'),
  ('allow_test_clock', false, 'Tests only: lets app.now override the clock. Never enable in production.');

-- The clock every rule uses. In production this is now(). It can be overridden ONLY when
-- allow_test_clock is true (set by the automated tests; clients cannot set database settings).
create or replace function public.game_now() returns timestamptz
language plpgsql stable as $$
declare o text;
begin
  o := nullif(current_setting('app.now', true), '');
  if o is not null and exists (select 1 from public.platform_flags where key = 'allow_test_clock' and bool_value) then
    return o::timestamptz;
  end if;
  return now();
end $$;

-- ── rules (mirrors src/config/game.ts — see tests/db/rules-parity.test.ts) ──────────────────
create table public.game_rules (
  key   text primary key,
  value bigint not null
);
create table public.destinations (
  id         text primary key,
  stat       text not null check (stat in ('vitality','agility','charm','curiosity')),
  base_coins int  not null check (base_coins >= 0)
);
create table public.seasons (
  id        text primary key,
  name      text not null,
  description text not null default '',
  starts_at timestamptz not null,
  ends_at   timestamptz not null check (ends_at > starts_at)
);

-- ── players ───────────────────────────────────────────────────────────────────────────────
create table public.profiles (
  id                     uuid primary key references auth.users (id) on delete cascade,
  role                   text not null default 'player' check (role in ('player','admin')),
  display_name           text not null check (char_length(btrim(display_name)) between 2 and 24),
  avatar_animal_id       text,
  title                  text not null default 'New Keeper',
  xp                     integer not null default 0 check (xp >= 0),
  level                  integer not null default 1 check (level between 1 and 50),
  verified               boolean not null default false,
  verification_requested boolean not null default false,
  status                 text not null default 'active' check (status in ('active','suspended')),
  featured_animal_id     text,
  is_demo                boolean not null default false,
  created_at             timestamptz not null default now(),
  last_active_at         timestamptz
);

-- ── catalogue (admin-managed; players read only) ──────────────────────────────────────────
create table public.animals (
  id               text primary key check (id ~ '^[a-z0-9-]{2,40}$'),
  name             text not null check (char_length(btrim(name)) >= 2),
  rarity           text not null check (rarity in ('common','uncommon','rare','epic','legendary')),
  coin_price       integer not null check (coin_price between 0 and 1000000),
  min_player_level integer not null default 1 check (min_player_level between 1 and 50),
  starter          boolean not null default false,
  active           boolean not null default true,
  base_stats       jsonb not null,
  growth           jsonb not null,
  /** Everything presentational (description, model path, clips, habitat …). Never used by rules. */
  def              jsonb not null
);

create table public.products (
  id            text primary key check (id ~ '^[a-z0-9-]{2,60}$'),
  type          text not null check (type in ('animal','bundle','cosmetic','cosmetic_bundle','decor','membership')),
  name          text not null check (char_length(btrim(name)) >= 2),
  description   text not null default '',
  peso_centavos integer check (peso_centavos between 0 and 99900),
  coin_price    integer check (coin_price between 0 and 1000000),
  grants        jsonb not null default '[]',
  badge         text,
  active        boolean not null default true,
  sort_order    integer not null default 0,
  check (peso_centavos is not null or coin_price is not null)
);

create table public.quest_defs (
  id           text primary key check (id ~ '^[a-z0-9-]{2,40}$'),
  cadence      text not null check (cadence in ('daily','weekly','seasonal','milestone','plus')),
  title        text not null check (char_length(btrim(title)) >= 2),
  description  text not null default '',
  metric       text not null check (metric in ('checkin','checkin_days','care_feed','care_play','care_groom','care_any','care_days','explore','animals_owned','rare_owned','max_animal_level','player_level')),
  target       integer not null check (target between 1 and 1000),
  reward_coins integer not null default 0 check (reward_coins between 0 and 5000),
  reward_xp    integer not null default 0 check (reward_xp between 0 and 5000),
  reward_points integer not null default 0 check (reward_points between 0 and 25),
  reward_item  jsonb,
  season_id    text references public.seasons (id),
  active       boolean not null default true,
  -- FAIR PLAY, enforced by the database itself: membership quests and milestones can never add
  -- reward points, whatever an admin types. Purchases and membership must not raise a reward share.
  constraint quest_points_fair_play check (cadence not in ('plus','milestone') or reward_points = 0)
);

-- ── what players own ──────────────────────────────────────────────────────────────────────
create table public.owned_animals (
  player_id   uuid not null references public.profiles (id) on delete cascade,
  animal_id   text not null references public.animals (id),
  level       integer not null default 1 check (level between 1 and 10),
  xp          integer not null default 0 check (xp >= 0),
  acquired_at timestamptz not null default now(),
  source      text not null check (source in ('starter','coins','purchase','bundle','reward')),
  display     jsonb not null default '{"backdrop":"meadow","frame":"wood","pedestal":"stone","effect":null,"decor":[]}',
  primary key (player_id, animal_id)
);
create table public.inventory (
  player_id   uuid not null references public.profiles (id) on delete cascade,
  kind        text not null check (kind in ('cosmetic','decor')),
  item_id     text not null,
  source      text not null,
  acquired_at timestamptz not null default now(),
  primary key (player_id, kind, item_id)
);
create table public.memberships (
  player_id             uuid primary key references public.profiles (id) on delete cascade,
  active                boolean not null default false,
  started_at            timestamptz,
  renews_at             timestamptz,
  cancel_at_period_end  boolean not null default false
);

-- ── activity (verified play) ──────────────────────────────────────────────────────────────
create table public.activity_events (
  id         bigint generated always as identity primary key,
  player_id  uuid not null references public.profiles (id) on delete cascade,
  kind       text not null check (kind in ('checkin','care','explore','quest','purchase','seed')),
  sub        text,
  animal_id  text,
  title      text not null,
  coins      integer not null default 0,
  xp         integer not null default 0,
  points     integer not null default 0 check (points >= 0),
  capped     boolean not null default false,
  at         timestamptz not null default now(),
  day        date not null,
  period     text not null check (period ~ '^\d{4}-(0[1-9]|1[0-2])$')
);
-- Duplicate protection lives in the database, not only in function code:
create unique index activity_one_checkin_per_day on public.activity_events (player_id, day) where kind = 'checkin';
create unique index activity_one_care_per_animal_type_day on public.activity_events (player_id, day, animal_id, sub) where kind = 'care';
create unique index activity_one_explore_per_destination_day on public.activity_events (player_id, day, sub) where kind = 'explore';
create index activity_by_player_period on public.activity_events (player_id, period);

create table public.quest_claims (
  player_id    uuid not null references public.profiles (id) on delete cascade,
  instance_key text not null,
  claimed_at   timestamptz not null default now(),
  primary key (player_id, instance_key)
);

-- ── ledger (append-only; see 0002) ────────────────────────────────────────────────────────
create sequence public.ledger_seq;
create table public.ledger_entries (
  id            uuid primary key default gen_random_uuid(),
  seq           bigint not null unique default nextval('public.ledger_seq'),
  tx_ref        text not null unique,
  wallet        text not null check (wallet in ('coins','reward')),
  player_id     uuid not null references public.profiles (id),
  amount        bigint not null check (amount <> 0),
  balance_after bigint not null check (balance_after >= 0),
  kind          text not null,
  reason        text not null check (char_length(btrim(reason)) > 0),
  status        text not null default 'posted' check (status in ('posted','pending','failed')),
  reverses_id   uuid unique references public.ledger_entries (id),
  created_at    timestamptz not null default now(),
  created_by    text not null default 'system',
  is_demo       boolean not null default false,
  idem_key      text
);
create unique index ledger_idem on public.ledger_entries (player_id, idem_key) where idem_key is not null;
create index ledger_by_player_wallet on public.ledger_entries (player_id, wallet, seq);

-- ── rewards ───────────────────────────────────────────────────────────────────────────────
create table public.reward_pools (
  period              text primary key check (period ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  status              text not null default 'draft' check (status in ('draft','approved','funded','allocated','closed','cancelled')),
  max_pool_centavos   bigint not null default 0 check (max_pool_centavos >= 0),
  approved_centavos   bigint not null default 0 check (approved_centavos >= 0),
  funded_centavos     bigint not null default 0 check (funded_centavos >= 0),
  approved_by         uuid references public.profiles (id),
  approved_at         timestamptz,
  funded_at           timestamptz,
  funding_ref         text,
  allocated_at        timestamptz,
  eligible_players    integer,
  total_points        bigint,
  created_at          timestamptz not null default now(),
  -- A pool can never be approved above its 20 % cap, funded above its approval, or be live without money.
  constraint pool_approved_within_cap check (approved_centavos <= max_pool_centavos),
  constraint pool_funded_within_approval check (funded_centavos <= approved_centavos),
  constraint pool_live_has_funding check (status not in ('funded','allocated','closed') or funded_centavos > 0)
);
create table public.reward_allocations (
  id               uuid primary key default gen_random_uuid(),
  period           text not null references public.reward_pools (period),
  player_id        uuid not null references public.profiles (id),
  points           bigint not null check (points > 0),
  share_bps        integer not null check (share_bps between 0 and 10000),
  amount_centavos  bigint not null check (amount_centavos > 0),
  capped           boolean not null default false,
  ledger_id        uuid not null unique references public.ledger_entries (id),
  created_at       timestamptz not null default now(),
  unique (period, player_id)            -- one allocation per player per pool: no duplicate payouts
);
create table public.reward_claims (
  id                uuid primary key default gen_random_uuid(),
  player_id         uuid not null references public.profiles (id),
  amount_centavos   bigint not null check (amount_centavos >= 5000),
  status            text not null default 'submitted' check (status in ('submitted','approved','rejected','cancelled','paid')),
  payout_status     text not null default 'not_started' check (payout_status in ('not_started','awaiting_payout_integration','paid','failed')),
  submitted_at      timestamptz not null default now(),
  reviewed_at       timestamptz,
  reviewed_by       uuid references public.profiles (id),
  review_note       text,
  hold_ledger_id    uuid not null unique references public.ledger_entries (id),
  release_ledger_id uuid unique references public.ledger_entries (id),
  is_demo           boolean not null default false
);

-- ── finance ───────────────────────────────────────────────────────────────────────────────
create table public.finance_records (
  id              uuid primary key default gen_random_uuid(),
  kind            text not null check (kind in ('revenue','refund','tax','processing_fee','direct_cost','operating_expense')),
  period          text not null check (period ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  amount_centavos bigint not null check (amount_centavos > 0),
  status          text not null check (status in ('collected','pending','void')),
  description     text not null check (char_length(btrim(description)) > 0),
  reference       text not null default '',
  recorded_by     uuid references public.profiles (id),
  created_at      timestamptz not null default now(),
  voided_reason   text,
  is_demo         boolean not null default false
);
create index finance_by_period on public.finance_records (period);

-- ── commerce & audit ──────────────────────────────────────────────────────────────────────
create table public.orders (
  id            uuid primary key default gen_random_uuid(),
  player_id     uuid not null references public.profiles (id),
  product_id    text not null,
  method        text not null check (method in ('coins','demo_checkout','payment')),
  peso_centavos integer not null default 0,
  coins         integer not null default 0,
  ledger_id     uuid references public.ledger_entries (id),
  created_at    timestamptz not null default now(),
  is_demo       boolean not null default false
);
create table public.audit_log (
  id     bigint generated always as identity primary key,
  at     timestamptz not null default now(),
  actor  text not null,
  action text not null,
  target text not null default '',
  detail text not null default ''
);

-- Idempotency: the same (player, key) always returns the first result and never applies twice.
create table public.idempotency_keys (
  player_id  uuid not null,
  key        text not null check (char_length(key) between 8 and 120),
  op         text not null,
  result     jsonb not null,
  created_at timestamptz not null default now(),
  primary key (player_id, key)
);

-- ── cosmetics & habitat packs (the server needs slot / free / plus-only to validate customisation) ──
create table public.cosmetics (
  id        text primary key,
  slot      text not null check (slot in ('backdrop','frame','pedestal','effect')),
  name      text not null,
  free      boolean not null default false,
  plus_only boolean not null default false
);
create table public.decor_packs (
  id   text primary key,
  name text not null
);

-- Which daily quests run on which day. Filled by the daily-quests job (or lazily on first use).
create table public.daily_quest_schedule (
  day      date not null,
  quest_id text not null references public.quest_defs (id),
  primary key (day, quest_id)
);
