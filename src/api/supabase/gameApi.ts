// The real-backend implementation of GameApi.
//
// TRUST MODEL
//   • Every rule — rewards, caps, cooldowns, wallet postings, pool maths, eligibility, claims — runs inside Postgres
//     (supabase/migrations/0005_functions.sql). This file only calls those functions and shapes their results.
//   • Reads that are safe to expose (own profile, own ledger, the catalogue) go through row-level-security selects.
//   • The browser never computes a balance or a reward. Anything displayed as money comes from the ledger / a pool row.
//   • Peso checkout, memberships and payouts are switched OFF in the database, so the matching calls fail with
//     `payments_disabled` / `payouts_disabled` however this client behaves.
//
// The adapter talks to a tiny `Transport` (see ./transport.ts) so it can be tested against real SQL without a live project.

import { addDays, dayKey, dayStartMs } from '@shared/time.ts';
import { ApiError } from '@/types';
import type {
  ActivityResult, ActivityStatus, AdminMembershipRow, AdminOverview, AdminPlayerRow, AdminPool, AnimalDef, AnimalDisplay, AuditEntry,
  BackendInfo, CareType, CollectionEntry, Dashboard, FinanceRecord, Grant, Insights, Inventory, LeaderboardRow, LedgerEntry, LedgerQuery,
  MembershipInfo, MonthlyReport, OwnedAnimal, PlayerProfile, PlayerSummary, ProductDef, ProductView, PublicProfile, QuestDef, QuestView, RewardAllocation, RewardClaim,
  RewardsOverview, SeasonInfo, Session, WalletKind, WalletOverview,
} from '@/types';
import { ANIMALS } from '@/config/animals';
import { EXPLORER_PLUS } from '@/config/products';
import { buildCollectionEntry, collectionScoreOf, levelInfo } from '@/lib/progress';
import type { GameApi } from '../types';
import type { Row, Transport } from './transport';

export interface GameApiOptions {
  /** How long catalogue reads (animals, products, quests) are reused. 0 disables the cache (tests). */
  catalogTtlMs?: number;
}

// ── row shapes returned by the selects below ───────────────────────────────────────────────────
interface AnimalRow { id: string; active: boolean; def: AnimalDef }
interface OwnedRow { animal_id: string; level: number; xp: number; acquired_at: string; source: OwnedAnimal['source']; display: AnimalDisplay }
interface ProductRow {
  id: string; type: ProductDef['type']; name: string; description: string; peso_centavos: number | null; coin_price: number | null;
  grants: Grant[]; badge: string | null; active: boolean; sort_order: number;
}
interface QuestRow {
  id: string; cadence: QuestDef['cadence']; title: string; description: string; metric: QuestDef['metric']; target: number;
  reward_coins: number; reward_xp: number; reward_points: number; reward_item: Grant | null; season_id: string | null; active: boolean;
}
interface RpcQuest { instanceKey: string; questId: string; progress: number; target: number; status: QuestView['status']; endsAt: string | null }

const animalOrder = new Map(ANIMALS.map((a, i) => [a.id, i]));
const byConfigOrder = (a: { id: string }, b: { id: string }) => (animalOrder.get(a.id) ?? 999) - (animalOrder.get(b.id) ?? 999) || (a.id < b.id ? -1 : 1);
const questOrder: Record<string, number> = { daily: 0, plus: 1, weekly: 2, seasonal: 3, milestone: 4 };

const toAnimal = (r: AnimalRow): AnimalDef => ({ ...r.def, id: r.id, active: r.active });
const toOwned = (r: OwnedRow): OwnedAnimal => ({ animalId: r.animal_id, level: r.level, xp: r.xp, acquiredAt: r.acquired_at, source: r.source, display: r.display });
const toProduct = (r: ProductRow): ProductDef => ({
  id: r.id, type: r.type, name: r.name, description: r.description, pesoCentavos: r.peso_centavos, coinPrice: r.coin_price, grants: r.grants,
  ...(r.badge ? { badge: r.badge } : {}), active: r.active, sortOrder: r.sort_order,
});
const toQuest = (r: QuestRow): QuestDef => ({
  id: r.id, cadence: r.cadence, title: r.title, description: r.description, metric: r.metric, target: r.target, rewardCoins: r.reward_coins,
  rewardXp: r.reward_xp, rewardPoints: r.reward_points, ...(r.reward_item ? { rewardItem: r.reward_item } : {}),
  ...(r.season_id ? { seasonId: r.season_id } : {}), active: r.active,
});
const toLedgerEntry = (r: Row): LedgerEntry => ({
  id: r.id, txRef: r.tx_ref, wallet: r.wallet, playerId: r.player_id, amount: Number(r.amount), balanceAfter: Number(r.balance_after), kind: r.kind,
  reason: r.reason, status: r.status, effectiveStatus: r.effective_status ?? r.status, reversesId: r.reverses_id ?? null, createdAt: r.created_at,
  createdBy: r.created_by, isDemo: Boolean(r.is_demo),
});
const LEDGER_COLUMNS = 'id, tx_ref, wallet, player_id, amount, balance_after, kind, reason, status, effective_status, reverses_id, created_at, created_by, is_demo';
const ANIMAL_COLUMNS = 'id, active, def';
const PRODUCT_COLUMNS = 'id, type, name, description, peso_centavos, coin_price, grants, badge, active, sort_order';
const QUEST_COLUMNS = 'id, cadence, title, description, metric, target, reward_coins, reward_xp, reward_points, reward_item, season_id, active';
const OWNED_COLUMNS = 'animal_id, level, xp, acquired_at, source, display';

/** JSON null → undefined for the optional level-up fields, so the UI's `if (r.playerLevelUp)` checks stay simple. */
function toActivityResult(r: Row): ActivityResult {
  const { playerLevelUp, animalLevelUp, ...rest } = r;
  return { ...rest, ...(playerLevelUp ? { playerLevelUp } : {}), ...(animalLevelUp ? { animalLevelUp } : {}) } as ActivityResult;
}

const unsupported = (what: string) => async (): Promise<never> => {
  throw new ApiError('unsupported', `${what} is only available in demo mode.`);
};

export function createGameApi(t: Transport, opts: GameApiOptions = {}): GameApi {
  const ttl = opts.catalogTtlMs ?? 30_000;
  const cache = new Map<string, { at: number; value: Promise<unknown> }>();
  function memo<T>(key: string, load: () => Promise<T>): Promise<T> {
    const hit = cache.get(key);
    if (ttl > 0 && hit && Date.now() - hit.at < ttl) return hit.value as Promise<T>;
    const value = load();
    if (ttl > 0) {
      cache.set(key, { at: Date.now(), value });
      value.catch(() => cache.delete(key)); // never cache a failure
    }
    return value;
  }
  const dropCatalogCache = () => cache.clear();
  // What the catalogue tables show depends on who is asking (an admin sees inactive rows; a player sees a retired animal only if they
  // own it), so a cached answer must never outlive a change of user.
  let cacheOwner: string | null = null;
  function cacheBelongsTo(userId: string | null) {
    if (userId !== cacheOwner) {
      cache.clear();
      cacheOwner = userId;
    }
  }

  // ── identity ───────────────────────────────────────────────────────────────────────────────
  async function me(): Promise<string> {
    const s = await t.auth.getSession();
    if (!s) throw new ApiError('not_signed_in', 'Please sign in.');
    cacheBelongsTo(s.userId);
    return s.userId;
  }

  // ── catalogue (cached briefly; admins' edits clear the cache) ─────────────────────────────────
  const animalCatalog = () => memo('animals', async () => (await t.select<AnimalRow>('animals', { columns: ANIMAL_COLUMNS })).sort(byConfigOrder).map(toAnimal));
  const productCatalog = () => memo('products', async () => (await t.select<ProductRow>('products', { columns: PRODUCT_COLUMNS, order: { column: 'sort_order' } })).map(toProduct));
  const questCatalog = () => memo('quests', async () => (await t.select<QuestRow>('quest_defs', { columns: QUEST_COLUMNS })).map(toQuest));
  const freeCosmetics = () => memo('free-cosmetics', async () => new Set((await t.select<{ id: string; free: boolean }>('cosmetics', { columns: 'id, free' })).filter((c) => c.free).map((c) => c.id)));

  // ── composed views ───────────────────────────────────────────────────────────────────────────
  const getProfile = () => t.rpc<PlayerProfile>('rpc_get_profile');
  const ownedRows = async (userId: string) => (await t.select<OwnedRow>('owned_animals', { columns: OWNED_COLUMNS, eq: { player_id: userId } })).map(toOwned);

  async function entryFor(animalId: string): Promise<CollectionEntry> {
    const userId = await me();
    const [animals, owned, profile, products] = await Promise.all([animalCatalog(), ownedRows(userId), getProfile(), productCatalog()]);
    const def = animals.find((a) => a.id === animalId);
    if (!def) throw new ApiError('not_found', 'That animal is not in the zoo.');
    return buildCollectionEntry(def, owned.find((o) => o.animalId === animalId) ?? null, profile.level, products);
  }

  async function questViews(): Promise<{ quests: QuestView[]; season: SeasonInfo | null }> {
    const [res, defs] = await Promise.all([t.rpc<{ quests: RpcQuest[]; season: SeasonInfo | null }>('rpc_list_quests'), questCatalog()]);
    const byId = new Map(defs.map((d) => [d.id, d]));
    const quests = res.quests.flatMap((q): QuestView[] => {
      const def = byId.get(q.questId);
      return def ? [{ instanceKey: q.instanceKey, def, progress: q.progress, target: q.target, status: q.status, endsAt: q.endsAt }] : [];
    });
    quests.sort((a, b) => (questOrder[a.def.cadence] ?? 9) - (questOrder[b.def.cadence] ?? 9) || (a.def.id < b.def.id ? -1 : 1));
    return { quests, season: res.season };
  }

  async function membership(userId: string): Promise<MembershipInfo> {
    const base: MembershipInfo = {
      active: false, plan: null, priceCentavos: EXPLORER_PLUS.pricePerMonthCentavos, renewsAt: null, cancelAtPeriodEnd: false, startedAt: null, isDemo: false,
    };
    const [row] = await t.select<{ active: boolean; started_at: string | null; renews_at: string | null; cancel_at_period_end: boolean }>('memberships', {
      columns: 'active, started_at, renews_at, cancel_at_period_end', eq: { player_id: userId }, limit: 1,
    });
    // A term that has lapsed is not active, whatever the stored flag says (the database applies the same rule).
    if (!row || !row.active || !row.renews_at || new Date(row.renews_at).getTime() <= Date.now()) return base;
    return { ...base, active: true, plan: 'explorer_plus', renewsAt: row.renews_at, cancelAtPeriodEnd: row.cancel_at_period_end, startedAt: row.started_at };
  }

  async function resolveActors(entries: AuditEntry[]): Promise<AuditEntry[]> {
    const ids = [...new Set(entries.map((e) => e.actor).filter((a) => /^[0-9a-f-]{36}$/i.test(a)))];
    if (!ids.length) return entries;
    const rows = await t.select<{ id: string; display_name: string }>('profiles', { columns: 'id, display_name', in: { id: ids } });
    const names = new Map(rows.map((r) => [r.id, r.display_name]));
    return entries.map((e) => ({ ...e, actor: names.get(e.actor) ?? e.actor }));
  }

  return {
    // ── session ──────────────────────────────────────────────────────────────────────────────
    async getBackendInfo(): Promise<BackendInfo> {
      let flags: { key: string; bool_value: boolean }[] = [];
      try {
        flags = await t.select('platform_flags', { columns: 'key, bool_value' });
      } catch {
        /* not signed in yet: stay fail-closed */
      }
      const on = (k: string) => flags.some((f) => f.key === k && f.bool_value);
      return { mode: 'supabase', paymentsEnabled: on('payments_enabled'), demoCheckout: false, payoutsEnabled: on('payouts_enabled') };
    },
    async getSession(): Promise<Session | null> {
      const s = await t.auth.getSession();
      cacheBelongsTo(s?.userId ?? null);
      if (!s) return null;
      const [p] = await t.select<{ display_name: string; role: string }>('profiles', { columns: 'display_name, role', eq: { id: s.userId }, limit: 1 });
      return {
        userId: s.userId, email: s.email, displayName: p?.display_name ?? s.email?.split('@')[0] ?? 'Keeper',
        // The role only decides which screens to show. Every admin action is checked again by the database.
        role: p?.role === 'admin' ? 'admin' : 'player', mode: 'supabase',
      };
    },
    signInDemo: unsupported('Demo sign-in'),
    async signInWithPassword(email, password) {
      await t.auth.signInWithPassword(email.trim(), password);
      const s = await this.getSession();
      if (!s) throw new ApiError('not_signed_in', 'Sign-in did not complete. Please try again.');
      return s;
    },
    signInWithGoogle: () => t.auth.signInWithGoogle(),
    async signUp(email, password, displayName) {
      const hasSession = await t.auth.signUp(email.trim(), password, displayName.trim());
      return hasSession ? this.getSession() : null;
    },
    async signOut() {
      await t.auth.signOut();
      cacheBelongsTo(null);
    },

    // ── player ───────────────────────────────────────────────────────────────────────────────
    async getDashboard(): Promise<Dashboard> {
      const userId = await me();
      const [profile, wallet, rewards, activity, qv, recentRows, animals, owned, products, board, mem] = await Promise.all([
        getProfile(),
        t.rpc<WalletOverview>('rpc_get_wallet'),
        t.rpc<RewardsOverview>('rpc_get_rewards_overview'),
        t.rpc<ActivityStatus>('rpc_activity_status'),
        questViews(),
        t.select<{ id: number; at: string; kind: string; title: string; coins: number; xp: number; points: number }>('activity_events', {
          columns: 'id, at, kind, title, coins, xp, points', eq: { player_id: userId }, neq: { kind: 'seed' }, order: { column: 'id', ascending: false }, limit: 6,
        }),
        animalCatalog(),
        ownedRows(userId),
        productCatalog(),
        t.rpc<LeaderboardRow[]>('rpc_get_leaderboard'),
        membership(userId),
      ]);
      const ownedIds = new Set(owned.map((o) => o.animalId));
      const featuredId = profile.featuredAnimalId ?? owned[0]?.animalId ?? null;
      const featuredDef = featuredId ? animals.find((a) => a.id === featuredId) : undefined;
      const top = board.slice(0, 5);
      const mine = board.find((r) => r.isMe);
      return {
        profile,
        level: levelInfo(profile.xp),
        coins: wallet.coins,
        reward: {
          availableCentavos: rewards.balance.availableCentavos,
          poolFundedCentavos: rewards.currentPool.fundedCentavos,
          poolStatus: rewards.currentPool.status,
          period: rewards.currentPeriod,
          pointsThisPeriod: rewards.pointsThisPeriod,
          minPoints: rewards.minPoints,
          isDemo: false,
        },
        animalsOwned: owned.length,
        animalsTotal: animals.filter((a) => a.active).length,
        collectionScore: collectionScoreOf(animals.filter((a) => ownedIds.has(a.id))),
        activity,
        quests: qv.quests.filter((q) => q.def.cadence !== 'milestone' && q.status !== 'locked'),
        recent: recentRows.map((e) => ({ id: `evt_${e.id}`, at: e.at, kind: e.kind, title: e.title, coins: e.coins, xp: e.xp, points: e.points })),
        featured: featuredDef ? buildCollectionEntry(featuredDef, owned.find((o) => o.animalId === featuredDef.id) ?? null, profile.level, products) : null,
        leaderboard: mine && !top.some((r) => r.isMe) ? [...top, mine] : top,
        season: qv.season,
        membership: mem,
      };
    },
    getProfile,
    async updateProfile(input) {
      if (input.displayName !== undefined) {
        const name = input.displayName.trim();
        if (name.length < 2 || name.length > 20 || !/^[\p{L}\p{N} ._'-]+$/u.test(name)) {
          throw new ApiError('validation', 'Display names are 2–20 characters (letters, numbers, spaces and . _ - only).');
        }
      }
      // null = "leave unchanged" in the database function
      await t.rpc('rpc_update_profile', {
        p_name: input.displayName?.trim() ?? null, p_avatar: input.avatarAnimalId ?? null, p_title: input.title ?? null,
      });
      return getProfile();
    },
    async requestVerification() {
      const p = await getProfile();
      if (p.verified) throw new ApiError('already_done', 'Your account is already verified.');
      await t.rpc('rpc_request_verification');
      return getProfile();
    },
    async chooseStarter(animalId, key) {
      await t.rpc('rpc_choose_starter', { p_animal: animalId, p_key: key });
      return entryFor(animalId);
    },

    // ── collection ───────────────────────────────────────────────────────────────────────────
    async listCollection() {
      const userId = await me();
      const [animals, owned, profile, products] = await Promise.all([animalCatalog(), ownedRows(userId), getProfile(), productCatalog()]);
      const ownedBy = new Map(owned.map((o) => [o.animalId, o]));
      return animals.filter((a) => a.active || ownedBy.has(a.id)).map((a) => buildCollectionEntry(a, ownedBy.get(a.id) ?? null, profile.level, products));
    },
    getAnimal: entryFor,
    async acquireAnimalWithCoins(animalId, key) {
      await t.rpc('rpc_acquire_animal', { p_animal: animalId, p_key: key });
      return entryFor(animalId);
    },
    async setAnimalDisplay(animalId, display) {
      await t.rpc('rpc_set_animal_display', { p_animal: animalId, p_patch: display });
      return entryFor(animalId);
    },
    async setFeaturedAnimal(animalId) {
      await t.rpc('rpc_set_featured', { p_animal: animalId });
    },
    async getInventory(): Promise<Inventory> {
      const userId = await me();
      const rows = await t.select<{ kind: string; item_id: string }>('inventory', { columns: 'kind, item_id', eq: { player_id: userId } });
      return {
        cosmetics: rows.filter((r) => r.kind === 'cosmetic').map((r) => r.item_id),
        decor: rows.filter((r) => r.kind === 'decor').map((r) => r.item_id),
      };
    },

    // ── activities & quests ──────────────────────────────────────────────────────────────────
    getActivityStatus: () => t.rpc<ActivityStatus>('rpc_activity_status'),
    async dailyCheckIn(key) {
      return toActivityResult(await t.rpc<Row>('rpc_daily_check_in', { p_key: key }));
    },
    async careForAnimal(animalId, type: CareType, key) {
      return toActivityResult(await t.rpc<Row>('rpc_care', { p_animal: animalId, p_type: type, p_key: key }));
    },
    async careForAll(key) {
      return toActivityResult(await t.rpc<Row>('rpc_care_all', { p_key: key }));
    },
    async explore(destinationId, animalId, key) {
      return toActivityResult(await t.rpc<Row>('rpc_explore', { p_dest: destinationId, p_animal: animalId, p_key: key }));
    },
    listQuests: questViews,
    async claimQuest(instanceKey, key) {
      return toActivityResult(await t.rpc<Row>('rpc_claim_quest', { p_instance: instanceKey, p_key: key }));
    },

    // ── marketplace & membership ─────────────────────────────────────────────────────────────
    async listProducts(): Promise<ProductView[]> {
      const userId = await me();
      const [products, owned, inv, free] = await Promise.all([
        productCatalog(),
        ownedRows(userId),
        t.select<{ kind: string; item_id: string }>('inventory', { columns: 'kind, item_id', eq: { player_id: userId } }),
        freeCosmetics(),
      ]);
      const ownedAnimals = new Set(owned.map((o) => o.animalId));
      const has = (g: Grant) =>
        g.kind === 'animal' ? ownedAnimals.has(g.id) : (g.kind === 'cosmetic' && free.has(g.id)) || inv.some((i) => i.kind === g.kind && i.item_id === g.id);
      return products
        .filter((p) => p.active)
        .slice()
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .map((p) => {
          const ownedCount = p.grants.filter(has).length;
          return { ...p, ownedCount, totalCount: p.grants.length, fullyOwned: p.grants.length > 0 && ownedCount === p.grants.length };
        });
    },
    purchaseWithCoins: (productId, key) => t.rpc('rpc_purchase_with_coins', { p_product: productId, p_key: key }),
    // Rejected by the database with `payments_disabled` until a verified payment provider is wired in.
    purchaseWithPesos: (productId, key) => t.rpc('rpc_purchase_with_pesos', { p_product: productId, p_key: key }),
    async getMembership() {
      return membership(await me());
    },
    async subscribeMembership(key) {
      return t.rpc<MembershipInfo>('rpc_subscribe_membership', { p_key: key });
    },
    async cancelMembership() {
      await t.rpc('rpc_cancel_membership');
      return membership(await me());
    },

    // ── wallet, rewards, leaderboard ─────────────────────────────────────────────────────────
    getWallet: () => t.rpc<WalletOverview>('rpc_get_wallet'),
    async listLedger(wallet: WalletKind, limit = 100) {
      const userId = await me();
      const rows = await t.select('ledger_view', { columns: LEDGER_COLUMNS, eq: { player_id: userId, wallet }, order: { column: 'seq', ascending: false }, limit });
      return rows.map(toLedgerEntry);
    },
    getRewards: () => t.rpc<RewardsOverview>('rpc_get_rewards_overview'),
    submitRewardClaim: (amountCentavos, key) => t.rpc<RewardClaim>('rpc_submit_claim', { p_amount: amountCentavos, p_key: key }),
    cancelRewardClaim: (claimId) => t.rpc<RewardClaim>('rpc_cancel_claim', { p_claim: claimId }),
    getLeaderboard: () => t.rpc<LeaderboardRow[]>('rpc_get_leaderboard'),

    // ── other players (only public fields ever leave the database) ───────────────────────────
    searchPlayers: (query) => t.rpc<PlayerSummary[]>('rpc_search_players', { p_query: query }),
    getPublicProfile: (playerId) => t.rpc<PublicProfile>('rpc_get_public_profile', { p_player: playerId }),
    listFriends: () => t.rpc<PlayerSummary[]>('rpc_list_friends'),
    async addFriend(playerId) {
      await t.rpc('rpc_add_friend', { p_friend: playerId });
    },
    async removeFriend(playerId) {
      await t.rpc('rpc_remove_friend', { p_friend: playerId });
    },
    async getInsights(): Promise<Insights> {
      const userId = await me();
      if (!(await membership(userId)).active) throw new ApiError('forbidden', 'Detailed gameplay statistics are part of Explorer Plus.');
      const todayKey = dayKey(Date.now());
      const dayKeys = Array.from({ length: 14 }, (_, i) => addDays(todayKey, i - 13));
      const events = await t.select<{ at: string; kind: string; coins: number; points: number }>('activity_events', {
        columns: 'at, kind, coins, points', eq: { player_id: userId }, neq: { kind: 'seed' },
        gte: { at: new Date(dayStartMs(dayKeys[0])).toISOString() }, limit: 5000,
      });
      const perDay = new Map(dayKeys.map((d) => [d, { day: d, points: 0, coins: 0, actions: 0 }]));
      const byKind = new Map<string, number>();
      for (const e of events) {
        const row = perDay.get(dayKey(new Date(e.at).getTime()));
        if (!row) continue;
        row.points += e.points;
        row.coins += Math.max(0, e.coins);
        row.actions += 1;
        byKind.set(e.kind, (byKind.get(e.kind) ?? 0) + 1);
      }
      const days = dayKeys.map((d) => perDay.get(d)!);
      return {
        days,
        totals: {
          points: days.reduce((n, d) => n + d.points, 0), coins: days.reduce((n, d) => n + d.coins, 0),
          actions: days.reduce((n, d) => n + d.actions, 0), activeDays: days.filter((d) => d.actions > 0).length,
        },
        byKind: [...byKind].map(([kind, count]) => ({ kind, count })).sort((a, b) => b.count - a.count),
      };
    },

    // ── demo-only helpers ────────────────────────────────────────────────────────────────────
    demoAdvance: unsupported('Time travel'),
    demoReset: unsupported('Resetting sample data'),
    demoNow: unsupported('The demo clock'),

    // ── admin (every call is re-checked by the database: is_admin()) ─────────────────────────
    adminOverview: () => t.rpc<AdminOverview>('rpc_admin_overview'),
    adminListPlayers: (search) => t.rpc<AdminPlayerRow[]>('rpc_admin_list_players', { p_search: search ?? null }),
    async adminSetPlayerStatus(playerId, status, reason) {
      await t.rpc('rpc_admin_set_player_status', { p_player: playerId, p_status: status, p_reason: reason });
    },
    async adminSetPlayerVerified(playerId, verified, reason) {
      await t.rpc('rpc_admin_set_player_verified', { p_player: playerId, p_verified: verified, p_reason: reason });
    },
    adminAdjustCoins: (playerId, amount, reason, key) =>
      t.rpc<LedgerEntry>('rpc_admin_adjust_coins', { p_player: playerId, p_amount: amount, p_reason: reason, p_key: key }),

    async adminListAnimals() {
      return (await t.select<AnimalRow>('animals', { columns: ANIMAL_COLUMNS })).sort(byConfigOrder).map(toAnimal);
    },
    async adminUpsertAnimal(def) {
      const out = await t.rpc<AnimalDef>('rpc_admin_upsert_animal', { p_def: def });
      dropCatalogCache();
      return out;
    },
    async adminListProducts() {
      return (await t.select<ProductRow>('products', { columns: PRODUCT_COLUMNS, order: { column: 'sort_order' } })).map(toProduct);
    },
    async adminUpsertProduct(def) {
      const out = await t.rpc<ProductDef>('rpc_admin_upsert_product', { p_def: def });
      dropCatalogCache();
      return out;
    },
    async adminListQuestDefs() {
      return (await t.select<QuestRow>('quest_defs', { columns: QUEST_COLUMNS })).map(toQuest);
    },
    async adminUpsertQuestDef(def) {
      const out = await t.rpc<QuestDef>('rpc_admin_upsert_quest', { p_def: def });
      dropCatalogCache();
      return out;
    },

    adminListLedger: (q: LedgerQuery) =>
      t.rpc<LedgerEntry[]>('rpc_admin_list_ledger', { p_wallet: q.wallet ?? null, p_player: q.playerId ?? null, p_search: q.search ?? null, p_limit: q.limit ?? 200 }),
    adminReverseEntry: (entryId, reason, key) => t.rpc<LedgerEntry>('rpc_admin_reverse_entry', { p_entry: entryId, p_reason: reason, p_key: key }),

    adminListFinance: (period) => t.rpc<FinanceRecord[]>('rpc_admin_list_finance', { p_period: period ?? null }),
    adminAddFinanceRecord: (input) =>
      t.rpc<FinanceRecord>('rpc_admin_add_finance', {
        p_kind: input.kind, p_period: input.period, p_amount: input.amountCentavos, p_status: input.status, p_description: input.description, p_reference: input.reference,
      }),
    adminSettleFinanceRecord: (id) => t.rpc<FinanceRecord>('rpc_admin_settle_finance', { p_id: id }),
    adminVoidFinanceRecord: (id, reason) => t.rpc<FinanceRecord>('rpc_admin_void_finance', { p_id: id, p_reason: reason }),

    adminListPools: () => t.rpc<AdminPool[]>('rpc_admin_list_pools'),
    adminProposePool: (period) => t.rpc<AdminPool>('rpc_admin_propose_pool', { p_period: period }),
    adminApprovePool: (period, amountCentavos) => t.rpc<AdminPool>('rpc_admin_approve_pool', { p_period: period, p_amount: amountCentavos }),
    adminFundPool: (period, amountCentavos, fundingRef) => t.rpc<AdminPool>('rpc_admin_fund_pool', { p_period: period, p_amount: amountCentavos, p_ref: fundingRef }),
    adminRunAllocation: (period, key) => t.rpc<AdminPool>('rpc_admin_run_allocation', { p_period: period, p_key: key }),
    adminClosePool: (period) => t.rpc<AdminPool>('rpc_admin_close_pool', { p_period: period }),
    adminCancelPool: (period, reason) => t.rpc<AdminPool>('rpc_admin_cancel_pool', { p_period: period, p_reason: reason }),
    adminListAllocations: (period) => t.rpc<RewardAllocation[]>('rpc_admin_list_allocations', { p_period: period }),

    adminListClaims: () => t.rpc<RewardClaim[]>('rpc_admin_list_claims'),
    adminReviewClaim: (claimId, decision, note) => t.rpc<RewardClaim>('rpc_admin_review_claim', { p_claim: claimId, p_decision: decision, p_note: note }),

    adminListMemberships: () => t.rpc<AdminMembershipRow[]>('rpc_admin_list_memberships'),
    adminMonthlyReport: (period) => t.rpc<MonthlyReport>('rpc_admin_monthly_report', { p_period: period }),
    async adminListAudit() {
      return resolveActors(await t.rpc<AuditEntry[]>('rpc_admin_list_audit'));
    },
  };
}
