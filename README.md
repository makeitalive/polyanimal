# Poly Animal World

A mobile-first, low-poly animal collection and activity game built with **React + Vite + TypeScript + Tailwind**, with a
**Supabase** backend (Auth, Postgres, Edge Functions) and a self-contained **demo backend** that runs entirely in the browser.

Players collect animals, care for them, explore, finish quests and level up. Game Coins and collection value are *play* currencies.
A separate **Reward Balance** can hold real cash rewards, but only when an administrator has approved and funded a monthly pool
from actual collected revenue — otherwise it shows ₱0.00. Nothing here is an investment product, and nothing promises income.

> **Payments and payouts are OFF.** No payment provider and no payout provider is integrated, and the database refuses peso
> checkout, membership checkout and "paid" claims until their flags are switched on (see [Before you go live](#before-you-go-live)).
> The demo backend never simulates a successful deposit or withdrawal.

---

## Quick start (demo mode)

```bash
npm install
npm run dev          # http://localhost:5173
```

With no environment variables the app runs against the **demo backend**: sample players, balances, pools and ledgers stored in
your browser's `localStorage`. Everything shows a **DEMO** tag, and the demo is never mixed with real records.
On the login page choose a persona:

| Persona | What you get |
|---|---|
| Play as Sunny Keeper | A player with history: animals, a ledger, past pool allocations, 14 days of activity |
| Start fresh as a new player | The first-run experience: starter picker, ₱0.00 rewards, empty states |
| Open the admin dashboard | Players, catalogue, ledger, reward pools, claims, finance, memberships, audit log |

The **Demo tools** menu (top right) can jump the demo clock to the next day or month (to try streaks, a month-end allocation, …) and
reset the sample data.

Useful commands:

```bash
npm run build        # typecheck + production build
npm test             # unit tests (rules maths, demo backend, config rules, job helpers)
npm run test:db      # runs the real SQL migrations in an in-process Postgres (PGlite) — see "Testing"
```

## About the assets (please read)

The asset pack in this folder is **3-D**, not 2-D images: *Cozy Zoo – Low Poly Mega Pack (Free Sampler)* as `.glb`/`.fbx`.
Nine animals are rigged and animated (Lion, Elephant, Giraffe, Giant Panda, Gorilla, Emperor Penguin, Harbor Seal, Crocodile,
Flamingo); the rest are habitat props. So the game **renders your `.glb` files directly**:

* Cards use a small PNG thumbnail rendered once from the model (cached; see below). Detail and care pages use a live 3-D viewer
  that plays the model's own animations.
* Models are **never recoloured, stretched or replaced**. Cosmetics (backdrops, frames, pedestals, effects) sit *around* the animal.
* The 9 `.glb` animals and 16 props the game uses are copied to `public/models/animals/` and `public/models/decor/`. The original
  pack folders are untouched.
* If an animal has no model (or fails to load) it shows a clean placeholder instead of breaking the layout.
* **Licence:** the pack may be used in commercial and non-commercial apps, but may **not** be resold or redistributed as a pack.
  Don't publish `public/models/` as a downloadable asset bundle.
* If you replace a model, bump `CACHE_VERSION` in `src/three/thumbnails.ts` so browsers drop the old thumbnail.

## Project layout

```
src/
  config/        ← everything content-related lives here (see "Adding an animal")
    animals.ts  rarity.ts  cosmetics.ts  products.ts  quests.ts  game.ts  notices.ts
  api/
    types.ts            the GameApi interface — the ONLY thing the UI talks to
    index.ts            picks the backend: Supabase if VITE_SUPABASE_* are set, else the demo
    demo/               browser-side "server" (rules, ledger, pools) for demo mode
    supabase/           the real adapter (gameApi.ts), supabase-js wiring, error mapping
  components/ pages/ hooks/ lib/ three/   UI, routes, shared maths, 3-D thumbnails & viewer
supabase/
  migrations/    0001 schema · 0002 ledger integrity · 0003 row-level security · 0004 rules · 0005 functions · 0006 social (friends, search, public profiles)
  functions/     daily-quests/ · monthly-pool/ (scheduled) · _shared/ (reward maths used by both server and demo)
  seed.sql       GENERATED from src/config — never edit by hand
  config.toml
tests/unit  tests/db
```

**Trust boundary.** The browser never decides a reward, a balance, a cap, an eligibility or a pool amount. Every such rule lives in
`supabase/migrations/0005_functions.sql` (and the demo mirrors it in `src/api/demo` so the demo behaves the same). The same pure
maths — `supabase/functions/_shared/rewards.ts` — is imported by the demo, the Edge Functions and the tests.

## What's in the app

| Area | Notes |
| --- | --- |
| **My Zoo** (`/zoo`) | A 3-D fenced zoo with every animal the player owns, plus scenery and any habitat decoration packs they own (each pack can be switched on/off). Animals wander, rest, eat at feed spots and show off, using their own clips (Walk, Eat, Roar, Swim…). They walk around props and each other. Tap an animal for its card; drag to orbit. Decorating is just for fun — it never changes points or rewards. Models live in `public/models/{animals,decor,world}/`. |
| **Quests** | Every quest card is tappable and has a **Go** button that opens the place where progress is made (`src/lib/quests.ts` maps each quest metric to a route). Finished quests keep **Claim**. |
| **How coins and rewards work** | A modal shown once per sign-in on Home (with a "don't show again" box), also reachable from the Home footer. Its tables are generated from the same config the game runs on (`src/lib/earnings.ts`). |
| **Your estimated reward** (`/rewards`) | The player's share of the *funded* monthly pool, using the same maths as the real allocation (`estimateShare` ⇄ `computeAllocations` in `supabase/functions/_shared/rewards.ts`, tested against each other). Shows the working, what happens if they claim it, and a "try the formula" table with numbers the player chooses (clearly labelled as an example, not a forecast). |
| **Find players** (`/players`, `/players/:id`) | Search by display name, add a one-way **friend**, and visit a public profile that shows the animals someone has collected. Only name, picture, title, level, Explorer Plus badge and collection are ever exposed — never email, balances, rewards or verification (enforced in `0006_social.sql` and tested). Leaderboard rows link to the same pages. |
| **Explorer Plus avatar** | Members get a violet avatar border with a small crown everywhere avatars appear (`Avatar plus`). |

### Why there is no "Game Coins → cash" table

Game Coins are **not convertible and not withdrawable** (the verbatim Game Coin Notice, and the ledger has no path for it).
Cash only ever comes from a revenue-funded monthly pool, shared by verified activity points. So the app shows:

* what playing earns in coins/XP/points, and what coins are *for* (items) — not a peso rate for coins; and
* the player's **estimated pool share in pesos**, which is zero whenever no pool is funded.

A real coin→cash rate would be a different business model (and a regulatory one), so it needs a business/legal/compliance decision
first. Withdrawing is a *claim* that an admin reviews; while `payouts_enabled` is off nothing is paid and nothing pretends to be.

## Adding an animal

Adding an animal needs **one config entry** (plus its model file):

1. Put the model in `public/models/animals/` (e.g. `ZOO_Animal_Zebra_1x2.glb`).
2. Add an entry to `ANIMALS` in `src/config/animals.ts`: `id`, `name`, `rarity`, `description`, `model`, `clips`/`careClips`
   (names of animations inside the file), `baseStats`, `growth`, `acquisition` (`coinPrice`, `minPlayerLevel`).
   Optionally give it a 2-D `image`; it is then shown as-is, never stretched. Leave `model: null` for a placeholder.
3. Optionally add a peso product that grants it in `src/config/products.ts` (a convenience only — an animal can always be earned
   with Game Coins).
4. Regenerate the database seed: `UPDATE_SEED=1 npm run test:db`. In a running Supabase project you can instead add or edit the
   animal from **Admin → Catalogue**.

The zoo needs no extra wiring: it works out how each animal moves, eats and shows off from its `clips` (and you may override
the moving/eating clips with `zoo: { move, eat }`). No component or asset path is hard-coded anywhere else. Rarity changes presentation and collection score only — never any
financial return.

## The reward model

* **Two separate balances.** *Game Coins* are earned by playing; they have no cash value and can't be withdrawn. The *Reward
  Balance* only ever receives allocations from a funded monthly pool.
* **Pool size.** Admins record revenue, refunds, taxes, payment fees and directly attributable costs. Only **collected** records
  count (pending, void and demo records never do). `maximum pool = 20% × (revenue − refunds − taxes − fees − direct costs)`,
  computed in the database and capped there at 20% no matter what a settings row says.
* **Lifecycle.** `draft → approved → funded → allocated → closed` (or `cancelled` before funding). An administrator approves an
  amount (never above the cap), then records the funding with a reference. Only a **funded** pool can be allocated, and only after
  the period has ended. After funding, its money figures and the period's finance records are locked.
* **Who shares.** Active players with at least **150 verified activity points** in the period. Share = `floor(funded × points ÷
  total points)`, capped at **20%** of the pool per player; leftovers stay unallocated (never redistributed or promised later).
  Allocation never exceeds the funded amount, runs once per period, and writes one ledger entry per player.
* **What does not count.** Buying animals, cosmetics, packs, bundles, or Explorer Plus; owning many animals; rarity; having
  lots of Game Coins. Plus quests and collection milestones carry **0 points** (the database rejects anything else). Repeatable
  activities add at most **40 points per day** for everyone. Purchases create no points. No purchase is needed to receive an
  earned reward.
* **Claims.** A verified player can claim ≥ ₱50 from their Reward Balance; the amount is held in the ledger. An admin approves
  or rejects. **Approval only records the decision** (`awaiting_payout_integration`); nothing is ever shown as paid while payouts
  are off, and the database refuses to mark a claim paid.
* **Ledger.** Every wallet change is an append-only row with a reference (`GC-…` / `RW-…`), timestamp, reason, status, the running
  balance, and who made it. Rows can't be updated or deleted by the app or by any admin (database triggers refuse it); a correction is a *new*
  entry that reverses the old one. Negative balances are impossible. Every mutation takes an idempotency key, so a double-click or
  network retry never pays twice.

The required notices (Reward, Game Coin, Purchase, Monthly Reward Pool, Reward Availability) live verbatim in
`src/config/notices.ts` and are shown on the wallet, marketplace and rewards pages.

## Connecting Supabase

1. **Create a project** at supabase.com (or run locally with the Supabase CLI: `supabase start`).
2. **Apply the schema** in order — locally `supabase db reset` applies the migrations and `seed.sql`; for a hosted project run
   `supabase db push` (migrations only) and then paste `supabase/seed.sql` into the SQL editor. Or paste
   `supabase/migrations/0001…0008` into the SQL editor one after another, then the seed. The seed is safe to re-run.
3. **Environment**: copy `.env.example` to `.env.local` and fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`
   (the public anon key — never the service-role key). Restart `npm run dev`; the DEMO bar disappears.
4. **Auth settings**: enable email sign-up in Supabase Auth. Sign-ups create a *player* profile and a 100-Game-Coin welcome gift.
   Nobody becomes an admin by signing up or through sign-up metadata.
   **Sign in with Google** (optional, the button is shown whenever Supabase is connected):
   1. Google Cloud → APIs & Services → Credentials → *Create OAuth client ID* → **Web application**. Under *Authorized redirect URIs* add
      `https://<project-ref>.supabase.co/auth/v1/callback` (the exact URL is shown in Supabase → Authentication → Providers → Google).
      Under *Authorized JavaScript origins* add your site origin(s), e.g. `https://<owner>.github.io` and `http://localhost:5173`.
   2. Supabase → Authentication → Providers → **Google**: switch it on and paste the **Client ID and Client secret** there. The secret lives
      only in Supabase — never in this repo, `.env` or a `VITE_*` variable.
   3. Supabase → Authentication → URL Configuration: set the **Site URL** to your live URL and add it (plus `http://localhost:5173/`) to
      **Redirect URLs**, with the trailing slash and the `/<repo>/` path on GitHub Pages.
   4. While the Google consent screen is in *Testing*, only the listed test users can sign in; publish it to allow everyone.
   New Google players start with their Google name (migration 0008) and the same 100-coin welcome gift.
5. **Create your first admin** (SQL editor, runs as the database owner):
   ```sql
   update public.profiles set role = 'admin' where id = (select id from auth.users where email = 'you@example.com');
   ```
6. **Edge Functions** (scheduled jobs):
   ```bash
   supabase secrets set CRON_SECRET=<a long random string>
   supabase functions deploy daily-quests monthly-pool --no-verify-jwt
   ```
   Then schedule them (Dashboard → Integrations → Cron, or `pg_cron` + `pg_net`):
   ```sql
   -- every day 00:05 Manila (16:05 UTC): make sure today's and tomorrow's daily quests exist
   select cron.schedule('daily-quests', '5 16 * * *', $$
     select net.http_post('https://<project-ref>.supabase.co/functions/v1/daily-quests',
       headers := jsonb_build_object('x-cron-secret', '<CRON_SECRET>'));
   $$);
   -- every day 01:00 Manila (17:00 UTC): refresh the DRAFT pool for the month that just ended
   select cron.schedule('monthly-pool', '0 17 * * *', $$
     select net.http_post('https://<project-ref>.supabase.co/functions/v1/monthly-pool',
       headers := jsonb_build_object('x-cron-secret', '<CRON_SECRET>'));
   $$);
   ```
   (Keep the secret in Supabase Vault rather than inline if you can.) The functions fail closed when `CRON_SECRET` is unset.
   `monthly-pool` **only creates a draft**. It never approves or funds a pool and never posts to a wallet.
7. **Month-end routine** (Admin → Rewards): record the month's finance records → review the draft → approve an amount (≤ 20%
   cap) → record the funding with its reference → run the allocation → review claims.

The app uses only the anon key plus the signed-in user's JWT. Row-level security lets players read their own data; there are no
table write grants at all — every change goes through the `rpc_*` functions, each of which re-checks `auth.uid()` / `is_admin()`.

## Testing

```bash
npm test            # 162 unit tests: reward maths and estimate, time zones, demo backend, config rules, zoo behaviour, assets, social
npm run test:db     # 110 database tests against the real SQL (PGlite = Postgres in-process)
npx tsc --noEmit
```

`test:db` boots one in-process Postgres per test file (10–50 s each on a busy machine; timeouts are set for that). It loads the actual migrations with a stubbed `auth` schema and the three Supabase roles, then checks, among other things:
the ledger can't be updated/deleted/overdrawn; idempotent replays; once-per-day check-in/care/exploration; the 40-point daily cap;
Plus quests/milestones can't carry points; the pool lifecycle and 20% cap; allocation ≤ funded and matches the shared TypeScript
maths; claims can't be marked paid; finance records lock after funding; players can't write tables or call internal functions;
the SQL rules match `src/config`; and the **real Supabase adapter** (`src/api/supabase/gameApi.ts`) running end to end as the
`authenticated` role. A shape-parity test runs the same actions on the demo backend and on the adapter and diffs every result's
fields, so the UI can't break because one backend returns a different shape.

**What is not covered:** nothing here has been run against a *hosted* Supabase project (auth e-mail flows, PostgREST, the Edge
Functions on Deno, cron). The SQL, adapter and rules are tested in-process; do a smoke test on a staging project before relying on it.

## Deploying to GitHub Pages

`.github/workflows/deploy.yml` builds the app on every push to `main` (unit tests → type-check → production build) and publishes it
with GitHub Pages at `https://<owner>.github.io/<repo>/`. The build is pointed at the Supabase project named in the workflow (URL +
publishable/anon key — public by design). Override them with the repository **Variables** `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY`.
Add the Pages URL under Supabase → Authentication → URL Configuration. Without those values the app falls back to **demo mode**.

One-time setup: **Settings → Pages → Build and deployment → Source: GitHub Actions**, then push (or run the workflow by hand).

* **Private repositories.** GitHub Pages on a private repo needs a paid plan (Pro, Team or Enterprise Cloud), and the published site
  is reachable by anyone with the link even though the repository is private.
* **The 3-D models are served to every visitor.** The asset licence allows using them in an app, but not re-uploading or
  redistributing them as a pack — so the original pack folders are git-ignored and only the models the game uses (`public/models/`,
  with the pack's `LICENSE.txt` beside them) are committed. Keep the repository private if you don't want those files browsable.
* **Anything `VITE_*` is baked into the public JavaScript.** Don't put secrets there (the Supabase *anon* key is designed to be public;
  the service-role key must never be).
* The app is built with `VITE_BASE=/<repo>/` so links, models and routes work under the sub-path, and `404.html` is a copy of the
  app shell so a reload or shared link such as `/<repo>/players` still opens the right page.

## Before you go live

`platform_flags` ships with `payments_enabled = false` and `payouts_enabled = false`, and the app code mirrors that. Do **not** switch
either on, or add a payment or payout integration, until the business, legal and compliance requirements have been reviewed for
where you operate (e.g. money-transmission and e-money rules, consumer protection and refunds, prize/promotion and gaming rules,
KYC and verification, data privacy, tax, and platform terms). Things this repository deliberately leaves to you:

* A payment provider **webhook** that records a *verified* payment (the browser must never be able to claim one).
* A payout provider, payout-status webhooks, and the review process behind "verified" accounts.
* Terms of service, privacy policy and the published reward policy that the Reward Availability notice refers to.
* Backups, monitoring, rate limiting / bot protection on sign-up, and an incident process for ledger corrections.

## Known limitations

* The `three` chunk (~1 MB, ~290 kB gzipped) is inherent to three.js; it loads only on pages that show a model.
* Card thumbnails are rendered on first view (a short software-GL cost on low-end devices), then cached per model.
* The 3-D zoo needs WebGL. In software-rendered browsers (headless, some VMs) it loads slowly and runs at a few frames per second; on real
  devices it is far faster. Static props are merged into a few meshes to keep draw calls low.
* Friends are a one-way bookmark list — there is no chat, trading or friend request flow.
* Clearing the avatar to "none" isn't supported on the Supabase backend (`rpc_update_profile` treats `null` as "unchanged").
* Demo-mode finance and pools are sample data only; they are never counted by the production maths (`is_demo` is excluded).
