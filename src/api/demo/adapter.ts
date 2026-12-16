import { addDays, dayKey, dayStartMs, periodBounds, periodKey, nextPeriod } from '@shared/time.ts';
import type { GameApi } from '../types';
import { ApiError } from '@/types';
import type {
  ActivityStatus, AdminMembershipRow, AdminPlayerRow, AnimalDef, CareType, CollectionEntry, Dashboard, Insights, LedgerEntry,
  LedgerQuery, ProductDef, QuestDef, Session, WalletKind, WalletOverview,
} from '@/types';
import { COSMETIC_BY_ID } from '@/config/cosmetics';
import { RARITY_BY_ID } from '@/config/rarity';
import { FEATURE_FLAGS } from '@/config/game';
import { getState, resetState, transact, type DemoState } from './state';
import { createNewPlayer, DEMO_IDS } from './seed';
import {
  acquireAnimalWithCoins, activeSeason, activityStatus, allowedTitles, animalDef, applyDisplay, audit, balanceOf,
  buyWithCoins, buyWithPesosDemo, cancelPlus, claimQuest, collectionScore, doCare, doCareAll, doCheckIn, doExplore, entryFor,
  getActivePlayer, getPlayer, grantAnimal, inventoryOf, isPlus, ledgerView, levelInfo, membershipOf, nowIso, nowMs, ownedOf,
  ownedRow, pointsInPeriod, postLedger, productViews, profileOf, questsFor, recentFeed, setClock, subscribePlus,
} from './engine';
import { addFriend, listFriends, publicProfile, removeFriend, searchPlayers } from './social';
import {
  addFinance, adminOverview, adminPoolDto, approvePool, cancelClaim, cancelPool, closePool, currentPeriod, financeSummary, fundPool,
  leaderboard, monthlyReport, poolRow, proposePool, reviewClaim, rewardBalance, rewardsOverview, runAllocation, settleFinance,
  submitClaim, voidFinance,
} from './rewardsEngine';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let latencyScale = 1;
/** Tests set this to 0 so the simulated network delay does not slow them down. */
export const setDemoLatencyScale = (n: number) => {
  latencyScale = n;
};
const latency = () => (latencyScale === 0 ? Promise.resolve() : sleep((90 + Math.random() * 140) * latencyScale));

function me(s: DemoState): { id: string; role: 'player' | 'admin' } {
  if (!s.sessionUserId) throw new ApiError('not_signed_in', 'Please sign in.');
  const p = getPlayer(s, s.sessionUserId);
  return { id: p.id, role: p.role };
}

function admin(s: DemoState): string {
  const u = me(s);
  if (u.role !== 'admin') throw new ApiError('forbidden', 'Administrator access required.');
  return u.id;
}

function sessionOf(s: DemoState, id: string): Session {
  const p = getPlayer(s, id);
  return { userId: p.id, email: p.email, displayName: p.displayName, role: p.role, mode: 'demo' };
}

/**
 * Wrap a mutation so the same idempotency key is only ever applied once. A retry (double click,
 * network replay, React strict-mode double invoke) returns the stored first result.
 */
function idempotent<T extends object>(s: DemoState, playerId: string, key: string, run: () => T): T {
  if (!key) throw new ApiError('validation', 'Missing idempotency key.');
  const k = `${playerId}:${key}`;
  if (k in s.idem) {
    const prev = s.idem[k] as T;
    return 'replayed' in prev ? { ...prev, replayed: true } : prev;
  }
  const out = run();
  s.idem[k] = out;
  return out;
}

const stripIdem = (e: ReturnType<typeof ledgerView>[number]): LedgerEntry => e;

export function createDemoApi(): GameApi {
  const read = async <T>(fn: (s: DemoState) => T): Promise<T> => {
    await latency();
    return fn(getState());
  };
  const write = async <T>(fn: (s: DemoState) => T): Promise<T> => {
    await latency();
    return transact(fn);
  };

  return {
    // ── session ──────────────────────────────────────────────────────────────────────────
    getBackendInfo: async () => ({ mode: 'demo', paymentsEnabled: FEATURE_FLAGS.paymentsEnabled, demoCheckout: true, payoutsEnabled: FEATURE_FLAGS.payoutsEnabled }),
    getSession: () => read((s) => (s.sessionUserId ? sessionOf(s, s.sessionUserId) : null)),
    signInDemo: (as) =>
      write((s) => {
        const id = as === 'admin' ? DEMO_IDS.admin : as === 'player' ? DEMO_IDS.player : createNewPlayer(s, nowIso(s)).id;
        s.sessionUserId = id;
        return sessionOf(s, id);
      }),
    signInWithPassword: async () => {
      throw new ApiError('unsupported', 'Email sign-in is available when a Supabase project is connected. Use the demo buttons instead.');
    },
    signInWithGoogle: async () => {
      throw new ApiError('unsupported', 'Google sign-in is available when a Supabase project is connected. Use the demo buttons instead.');
    },
    signUp: async () => {
      throw new ApiError('unsupported', 'Sign-up is available when a Supabase project is connected. Use the demo buttons instead.');
    },
    signOut: () =>
      write((s) => {
        s.sessionUserId = null;
      }),

    // ── player ───────────────────────────────────────────────────────────────────────────
    getDashboard: () =>
      read((s): Dashboard => {
        const { id } = me(s);
        const player = getPlayer(s, id);
        const period = currentPeriod(s);
        const rb = rewardBalance(s, id);
        const pool = poolRow(s, period);
        const featuredId = player.featuredAnimalId ?? ownedOf(s, id)[0]?.animalId ?? null;
        const featuredDef = featuredId ? s.animals.find((a) => a.id === featuredId) : undefined;
        const board = leaderboard(s, id);
        const top = board.slice(0, 5);
        const mine = board.find((r) => r.isMe);
        return {
          profile: profileOf(s, player),
          level: levelInfo(player.xp),
          coins: balanceOf(s, id, 'coins'),
          reward: {
            availableCentavos: rb.availableCentavos,
            poolFundedCentavos: pool && ['funded', 'allocated', 'closed'].includes(pool.status) ? pool.fundedCentavos : 0,
            poolStatus: pool?.status ?? 'none',
            period,
            pointsThisPeriod: pointsInPeriod(s, id, period),
            minPoints: 150,
            isDemo: true,
          },
          animalsOwned: ownedOf(s, id).length,
          animalsTotal: s.animals.filter((a) => a.active).length,
          collectionScore: collectionScore(s, id),
          activity: activityStatus(s, id),
          quests: questsFor(s, id).filter((q) => q.def.cadence !== 'milestone' && q.status !== 'locked'),
          recent: recentFeed(s, id, 6),
          featured: featuredDef ? entryFor(s, id, featuredDef) : null,
          leaderboard: mine && !top.some((r) => r.isMe) ? [...top, mine] : top,
          season: activeSeason(s),
          membership: membershipOf(s, id),
        };
      }),
    getProfile: () => read((s) => profileOf(s, getPlayer(s, me(s).id))),
    updateProfile: (input) =>
      write((s) => {
        const p = getActivePlayer(s, me(s).id);
        if (input.displayName !== undefined) {
          const name = input.displayName.trim();
          if (name.length < 2 || name.length > 20 || !/^[\p{L}\p{N} ._'-]+$/u.test(name)) {
            throw new ApiError('validation', 'Display names are 2–20 characters (letters, numbers, spaces and . _ - only).');
          }
          p.displayName = name;
        }
        if (input.avatarAnimalId !== undefined) {
          if (input.avatarAnimalId !== null && !ownedRow(s, p.id, input.avatarAnimalId)) throw new ApiError('forbidden', 'Choose an animal you have collected.');
          p.avatarAnimalId = input.avatarAnimalId;
        }
        if (input.title !== undefined) {
          if (!allowedTitles(s, p.id).includes(input.title)) throw new ApiError('forbidden', 'That title is not available to you.');
          p.title = input.title;
        }
        return profileOf(s, p);
      }),
    requestVerification: () =>
      write((s) => {
        const p = getActivePlayer(s, me(s).id);
        if (p.verified) throw new ApiError('already_done', 'Your account is already verified.');
        p.verificationRequested = true;
        return profileOf(s, p);
      }),
    chooseStarter: (animalId, key) =>
      write((s) => {
        const { id } = me(s);
        return idempotent(s, id, key, () => {
          const p = getActivePlayer(s, id);
          if (ownedOf(s, id).length > 0) throw new ApiError('conflict', 'You already have a starter animal.');
          if (!s.animals.some((a) => a.id === animalId && a.active && a.acquisition.starter)) throw new ApiError('validation', 'Pick one of the starter animals.');
          grantAnimal(s, id, animalId, 'starter');
          p.featuredAnimalId = animalId;
          p.avatarAnimalId = animalId;
          return entryFor(s, id, animalDef(s, animalId));
        });
      }),

    // ── collection ───────────────────────────────────────────────────────────────────────
    listCollection: () =>
      read((s) => {
        const { id } = me(s);
        return s.animals.filter((a) => a.active || ownedRow(s, id, a.id)).map((a) => entryFor(s, id, a));
      }),
    getAnimal: (animalId) => read((s) => entryFor(s, me(s).id, animalDef(s, animalId))),
    acquireAnimalWithCoins: (animalId, key) =>
      write((s) => {
        const { id } = me(s);
        return idempotent(s, id, key, () => acquireAnimalWithCoins(s, id, animalId)) as CollectionEntry;
      }),
    setAnimalDisplay: (animalId, display) =>
      write((s) => {
        const { id } = me(s);
        getActivePlayer(s, id);
        applyDisplay(s, id, animalId, display);
        return entryFor(s, id, animalDef(s, animalId));
      }),
    setFeaturedAnimal: (animalId) =>
      write((s) => {
        const p = getActivePlayer(s, me(s).id);
        if (!ownedRow(s, p.id, animalId)) throw new ApiError('forbidden', 'Feature an animal from your collection.');
        p.featuredAnimalId = animalId;
      }),
    getInventory: () => read((s) => inventoryOf(s, me(s).id)),

    // ── activities & quests ──────────────────────────────────────────────────────────────
    getActivityStatus: () => read((s): ActivityStatus => activityStatus(s, me(s).id)),
    dailyCheckIn: (key) =>
      write((s) => {
        const { id } = me(s);
        return idempotent(s, id, key, () => doCheckIn(s, id));
      }),
    careForAnimal: (animalId, type: CareType, key) =>
      write((s) => {
        const { id } = me(s);
        return idempotent(s, id, key, () => doCare(s, id, animalId, type));
      }),
    careForAll: (key) =>
      write((s) => {
        const { id } = me(s);
        return idempotent(s, id, key, () => doCareAll(s, id));
      }),
    explore: (destinationId, animalId, key) =>
      write((s) => {
        const { id } = me(s);
        return idempotent(s, id, key, () => doExplore(s, id, destinationId, animalId));
      }),
    listQuests: () => read((s) => ({ quests: questsFor(s, me(s).id), season: activeSeason(s) })),
    claimQuest: (instanceKey, key) =>
      write((s) => {
        const { id } = me(s);
        return idempotent(s, id, key, () => claimQuest(s, id, instanceKey));
      }),

    // ── marketplace & membership ─────────────────────────────────────────────────────────
    listProducts: () => read((s) => productViews(s, me(s).id).filter((p) => p.active)),
    purchaseWithCoins: (productId, key) =>
      write((s) => {
        const { id } = me(s);
        return idempotent(s, id, key, () => buyWithCoins(s, id, productId));
      }),
    purchaseWithPesos: (productId, key) =>
      write((s) => {
        const { id } = me(s);
        return idempotent(s, id, key, () => buyWithPesosDemo(s, id, productId));
      }),
    getMembership: () => read((s) => membershipOf(s, me(s).id)),
    subscribeMembership: (key) =>
      write((s) => {
        const { id } = me(s);
        return idempotent(s, id, key, () => subscribePlus(s, id));
      }),
    cancelMembership: () => write((s) => cancelPlus(s, me(s).id)),

    // ── wallet, rewards, leaderboard ─────────────────────────────────────────────────────
    getWallet: () =>
      read((s): WalletOverview => {
        const { id } = me(s);
        const d = dayKey(nowMs(s));
        const coinsEntries = s.ledger.filter((e) => e.playerId === id && e.wallet === 'coins' && e.status === 'posted');
        const earnedToday = coinsEntries.filter((e) => e.amount > 0 && dayKey(new Date(e.createdAt).getTime()) === d).reduce((n, e) => n + e.amount, 0);
        return {
          coins: balanceOf(s, id, 'coins'),
          coinsEarnedToday: earnedToday,
          coinsLifetimeEarned: coinsEntries.filter((e) => e.amount > 0).reduce((n, e) => n + e.amount, 0),
          coinsLifetimeSpent: -coinsEntries.filter((e) => e.amount < 0).reduce((n, e) => n + e.amount, 0),
          reward: rewardBalance(s, id),
          isDemo: true,
        };
      }),
    listLedger: (wallet: WalletKind, limit = 100) =>
      read((s) => {
        const { id } = me(s);
        const rows = s.ledger.filter((e) => e.playerId === id && e.wallet === wallet).slice().reverse().slice(0, limit);
        return ledgerView(s, rows).map(stripIdem);
      }),
    getRewards: () => read((s) => rewardsOverview(s, me(s).id)),
    submitRewardClaim: (amount, key) =>
      write((s) => {
        const { id } = me(s);
        return idempotent(s, id, key, () => ({ ...submitClaim(s, id, amount), replayed: false })) as never;
      }),
    cancelRewardClaim: (claimId) => write((s) => cancelClaim(s, me(s).id, claimId)),
    getLeaderboard: () => read((s) => leaderboard(s, me(s).id).slice(0, 25)),

    // ── other players ────────────────────────────────────────────────────────────────────
    searchPlayers: (query) => read((s) => searchPlayers(s, me(s).id, query)),
    getPublicProfile: (playerId) => read((s) => publicProfile(s, me(s).id, playerId)),
    listFriends: () => read((s) => listFriends(s, me(s).id)),
    addFriend: (playerId) => write((s) => addFriend(s, me(s).id, playerId)),
    removeFriend: (playerId) => write((s) => removeFriend(s, me(s).id, playerId)),
    getInsights: () =>
      read((s): Insights => {
        const { id } = me(s);
        if (!isPlus(s, id)) throw new ApiError('forbidden', 'Detailed gameplay statistics are part of Explorer Plus.');
        const todayKey = dayKey(nowMs(s));
        const days = Array.from({ length: 14 }, (_, i) => addDays(todayKey, i - 13)).map((day) => {
          const ev = s.events.filter((e) => e.playerId === id && e.day === day && e.kind !== 'seed');
          return { day, points: ev.reduce((n, e) => n + e.points, 0), coins: ev.reduce((n, e) => n + Math.max(0, e.coins), 0), actions: ev.length };
        });
        const window = s.events.filter((e) => e.playerId === id && e.kind !== 'seed' && days.some((d) => d.day === e.day));
        const byKind = new Map<string, number>();
        window.forEach((e) => byKind.set(e.kind, (byKind.get(e.kind) ?? 0) + 1));
        return {
          days,
          totals: {
            points: days.reduce((n, d) => n + d.points, 0), coins: days.reduce((n, d) => n + d.coins, 0),
            actions: days.reduce((n, d) => n + d.actions, 0), activeDays: days.filter((d) => d.actions > 0).length,
          },
          byKind: [...byKind].map(([kind, count]) => ({ kind, count })).sort((a, b) => b.count - a.count),
        };
      }),

    // ── demo helpers ─────────────────────────────────────────────────────────────────────
    demoAdvance: (to) =>
      write((s) => {
        const t = nowMs(s);
        const target = to === 'next-day' ? dayStartMs(addDays(dayKey(t), 1)) + 3_600_000 : periodBounds(nextPeriod(periodKey(t))).startMs + 3_600_000;
        setClock(s, target);
        return { now: nowIso(s) };
      }),
    demoReset: async () => {
      await latency();
      const keep = getState().sessionUserId;
      resetState();
      if (keep) transact((s) => { s.sessionUserId = keep; });
    },
    demoNow: () => read((s) => nowIso(s)),

    // ── admin ────────────────────────────────────────────────────────────────────────────
    adminOverview: () => read((s) => (admin(s), adminOverview(s))),
    adminListPlayers: (search) =>
      read((s) => {
        admin(s);
        const period = currentPeriod(s);
        const q = search?.trim().toLowerCase();
        return s.players
          .filter((p) => p.role === 'player' && (!q || p.displayName.toLowerCase().includes(q) || p.id.includes(q)))
          .map((p): AdminPlayerRow => ({
            ...profileOf(s, p), email: p.email, coins: balanceOf(s, p.id, 'coins'), rewardAvailableCentavos: balanceOf(s, p.id, 'reward'),
            pointsThisPeriod: pointsInPeriod(s, p.id, period), animalsOwned: ownedOf(s, p.id).length, lastActiveAt: p.lastActiveAt, isDemo: true,
          }));
      }),
    adminSetPlayerStatus: (playerId, status, reason) =>
      write((s) => {
        const a = admin(s);
        if (reason.trim().length < 5) throw new ApiError('validation', 'Please give a reason (5+ characters).');
        const p = getPlayer(s, playerId);
        p.status = status;
        audit(s, a, `player.${status}`, playerId, reason.trim());
      }),
    adminSetPlayerVerified: (playerId, verified, reason) =>
      write((s) => {
        const a = admin(s);
        if (reason.trim().length < 5) throw new ApiError('validation', 'Please give a reason (5+ characters).');
        const p = getPlayer(s, playerId);
        p.verified = verified;
        if (verified) p.verificationRequested = false;
        audit(s, a, verified ? 'player.verify' : 'player.unverify', playerId, reason.trim());
      }),
    adminAdjustCoins: (playerId, amount, reason, key) =>
      write((s) => {
        const a = admin(s);
        const target = getPlayer(s, playerId);
        if (target.role !== 'player') throw new ApiError('validation', 'Choose a player account.');
        return idempotent(s, a, key, () => {
          if (reason.trim().length < 8) throw new ApiError('validation', 'Adjustments need a clear reason (8+ characters).');
          if (!Number.isSafeInteger(amount) || amount === 0 || Math.abs(amount) > 50_000) throw new ApiError('validation', 'Amount must be a non-zero whole number up to 50,000 coins.');
          const e = postLedger(s, { playerId, wallet: 'coins', amount, kind: 'admin_adjustment', reason: reason.trim(), createdBy: `admin:${a}`, idemKey: `adj:${key}` });
          audit(s, a, 'coins.adjust', e.txRef, `${amount > 0 ? '+' : ''}${amount} coins for ${target.displayName}: ${reason.trim()}`);
          return ledgerView(s, [e])[0] as LedgerEntry & object;
        });
      }),

    adminListAnimals: () => read((s) => (admin(s), s.animals)),
    adminUpsertAnimal: (def) =>
      write((s) => {
        const a = admin(s);
        validateAnimal(def);
        const i = s.animals.findIndex((x) => x.id === def.id);
        if (i >= 0) s.animals[i] = def;
        else s.animals.push(def);
        audit(s, a, i >= 0 ? 'catalog.animal.update' : 'catalog.animal.add', def.id, `${def.name} · ${def.rarity} · ${def.acquisition.coinPrice} coins`);
        return def;
      }),
    adminListProducts: () => read((s) => (admin(s), s.products)),
    adminUpsertProduct: (def) =>
      write((s) => {
        const a = admin(s);
        validateProduct(def);
        const i = s.products.findIndex((x) => x.id === def.id);
        if (i >= 0) s.products[i] = def;
        else s.products.push({ ...def, sortOrder: s.products.length });
        audit(s, a, i >= 0 ? 'catalog.product.update' : 'catalog.product.add', def.id, `${def.name} · ₱${(def.pesoCentavos ?? 0) / 100} · ${def.coinPrice ?? '—'} coins`);
        return def;
      }),
    adminListQuestDefs: () => read((s) => (admin(s), s.quests)),
    adminUpsertQuestDef: (def) =>
      write((s) => {
        const a = admin(s);
        validateQuest(def);
        const i = s.quests.findIndex((x) => x.id === def.id);
        if (i >= 0) s.quests[i] = def;
        else s.quests.push(def);
        audit(s, a, i >= 0 ? 'quest.update' : 'quest.add', def.id, `${def.title} · ${def.rewardCoins} coins · ${def.rewardPoints} points`);
        return def;
      }),

    adminListLedger: (q: LedgerQuery) =>
      read((s) => {
        admin(s);
        const names = new Map(s.players.map((p) => [p.id, p.displayName]));
        const needle = q.search?.trim().toLowerCase();
        const rows = s.ledger
          .filter((e) => (!q.wallet || q.wallet === 'all' || e.wallet === q.wallet) && (!q.playerId || e.playerId === q.playerId))
          .filter((e) => !needle || e.txRef.toLowerCase().includes(needle) || e.reason.toLowerCase().includes(needle) || e.kind.includes(needle) || (names.get(e.playerId) ?? '').toLowerCase().includes(needle))
          .slice()
          .reverse()
          .slice(0, q.limit ?? 200);
        return ledgerView(s, rows).map((e) => ({ ...e, reason: `${e.reason}`, createdBy: e.createdBy, playerName: names.get(e.playerId) })) as LedgerEntry[];
      }),
    adminReverseEntry: (entryId, reason, key) =>
      write((s) => {
        const a = admin(s);
        return idempotent(s, a, key, () => {
          const orig = s.ledger.find((e) => e.id === entryId);
          if (!orig) throw new ApiError('not_found', 'Transaction not found.');
          if (reason.trim().length < 8) throw new ApiError('validation', 'A reversal needs a clear reason (8+ characters).');
          if (orig.reversesId) throw new ApiError('conflict', 'A reversal cannot itself be reversed.');
          if (s.ledger.some((e) => e.reversesId === orig.id)) throw new ApiError('conflict', 'This transaction has already been reversed.');
          if (orig.kind === 'claim_hold' || orig.kind === 'claim_release') throw new ApiError('conflict', 'Claim holds are released by rejecting or cancelling the claim.');
          if (orig.wallet === 'reward' && orig.kind !== 'reward_allocation') throw new ApiError('conflict', 'Only a reward allocation can be reversed.');
          const e = postLedger(s, {
            playerId: orig.playerId, wallet: orig.wallet, amount: -orig.amount, kind: 'reversal', reversesId: orig.id,
            reason: `Reversal of ${orig.txRef}: ${reason.trim()}`, createdBy: `admin:${a}`, idemKey: `reverse:${orig.id}`,
          });
          audit(s, a, 'ledger.reverse', orig.txRef, `${reason.trim()} (new entry ${e.txRef})`);
          return ledgerView(s, [e])[0] as LedgerEntry & object;
        });
      }),

    adminListFinance: (period) => read((s) => (admin(s), s.finance.filter((f) => !period || f.period === period).slice().reverse())),
    adminAddFinanceRecord: (input) => write((s) => addFinance(s, admin(s), input)),
    adminSettleFinanceRecord: (id) => write((s) => settleFinance(s, admin(s), id)),
    adminVoidFinanceRecord: (id, reason) => write((s) => voidFinance(s, admin(s), id, reason)),

    adminListPools: () =>
      read((s) => {
        admin(s);
        const cur = currentPeriod(s);
        const periods = new Set([cur, ...s.pools.map((p) => p.period)]);
        // always offer the current and previous period so an admin can start a pool
        const prev = periodKey(periodBounds(cur).startMs - 1);
        periods.add(prev);
        return [...periods].sort().reverse().map((period) => {
          const row = poolRow(s, period);
          if (row) return adminPoolDto(s, row);
          const fin = financeSummary(s, period);
          return {
            period, created: false, status: 'draft' as const, maxPoolCentavos: fin.maxPool, approvedCentavos: 0, fundedCentavos: 0, allocatedCentavos: 0,
            unallocatedCentavos: 0, approvedBy: null, approvedAt: null, fundedAt: null, fundingRef: null, allocatedAt: null,
            eligiblePlayers: null, totalPoints: null, formula: { capBps: 2000, minPoints: 150, maxShareBps: 2000 }, isDemo: true as const,
            finance: fin,
          };
        });
      }),
    adminProposePool: (period) => write((s) => adminPoolDto(s, proposePool(s, admin(s), period))),
    adminApprovePool: (period, amount) => write((s) => adminPoolDto(s, approvePool(s, admin(s), period, amount))),
    adminFundPool: (period, amount, ref) => write((s) => adminPoolDto(s, fundPool(s, admin(s), period, amount, ref))),
    adminRunAllocation: (period, key) =>
      write((s) => {
        const a = admin(s);
        return idempotent(s, a, key, () => adminPoolDto(s, runAllocation(s, a, period)) as never);
      }),
    adminClosePool: (period) => write((s) => adminPoolDto(s, closePool(s, admin(s), period))),
    adminCancelPool: (period, reason) => write((s) => adminPoolDto(s, cancelPool(s, admin(s), period, reason))),
    adminListAllocations: (period) =>
      read((s) => {
        admin(s);
        const names = new Map(s.players.map((p) => [p.id, p.displayName]));
        return s.allocations.filter((a) => a.period === period).map((a) => ({ ...a, playerName: names.get(a.playerId) }));
      }),

    adminListClaims: () =>
      read((s) => {
        admin(s);
        const names = new Map(s.players.map((p) => [p.id, p.displayName]));
        return s.claims.slice().reverse().map((c) => ({ ...c, playerName: names.get(c.playerId) }));
      }),
    adminReviewClaim: (claimId, decision, note) => write((s) => reviewClaim(s, admin(s), claimId, decision, note)),

    adminListMemberships: () =>
      read((s): AdminMembershipRow[] => {
        admin(s);
        return s.players
          .filter((p) => p.role === 'player')
          .map((p) => ({ p, m: membershipOf(s, p.id) }))
          .filter(({ m }) => m.active || m.startedAt)
          .map(({ p, m }) => ({ playerId: p.id, displayName: p.displayName, active: m.active, startedAt: m.startedAt, renewsAt: m.renewsAt, cancelAtPeriodEnd: m.cancelAtPeriodEnd, isDemo: true }));
      }),
    adminMonthlyReport: (period) => read((s) => (admin(s), monthlyReport(s, period))),
    adminListAudit: () => read((s) => (admin(s), s.audit.slice().reverse().slice(0, 300))),
  };
}

// ── validation of admin-edited catalog rows ────────────────────────────────────────────────────
const STAT_KEYS = ['vitality', 'agility', 'charm', 'curiosity'] as const;

function validateAnimal(d: AnimalDef) {
  if (!/^[a-z0-9-]{2,40}$/.test(d.id)) throw new ApiError('validation', 'Animal id must be 2–40 lowercase letters, numbers or dashes.');
  if (d.name.trim().length < 2) throw new ApiError('validation', 'Give the animal a name.');
  if (!(d.rarity in RARITY_BY_ID)) throw new ApiError('validation', 'Unknown rarity.');
  for (const k of STAT_KEYS) {
    if (!(d.baseStats[k] >= 0 && d.baseStats[k] <= 30) || !(d.growth[k] >= 0 && d.growth[k] <= 3)) throw new ApiError('validation', `Stat ${k} is out of range.`);
  }
  if (!Number.isInteger(d.acquisition.coinPrice) || d.acquisition.coinPrice < 0 || d.acquisition.coinPrice > 1_000_000) throw new ApiError('validation', 'Coin price must be a whole number (0–1,000,000).');
  if (!Number.isInteger(d.acquisition.minPlayerLevel) || d.acquisition.minPlayerLevel < 1 || d.acquisition.minPlayerLevel > 50) throw new ApiError('validation', 'Minimum level must be 1–50.');
}

function validateProduct(p: ProductDef) {
  if (!/^[a-z0-9-]{2,60}$/.test(p.id)) throw new ApiError('validation', 'Product id must be lowercase letters, numbers or dashes.');
  if (p.name.trim().length < 2) throw new ApiError('validation', 'Give the product a name.');
  if (p.pesoCentavos !== null && (!Number.isInteger(p.pesoCentavos) || p.pesoCentavos < 0 || p.pesoCentavos > 99_900)) throw new ApiError('validation', 'Peso price must be between ₱0 and ₱999.');
  if (p.coinPrice !== null && (!Number.isInteger(p.coinPrice) || p.coinPrice < 0 || p.coinPrice > 1_000_000)) throw new ApiError('validation', 'Coin price must be a whole number.');
  if (p.pesoCentavos === null && p.coinPrice === null) throw new ApiError('validation', 'Set a peso price, a coin price, or both.');
  for (const g of p.grants) {
    if (g.kind === 'cosmetic' && !COSMETIC_BY_ID[g.id]) throw new ApiError('validation', `Unknown cosmetic "${g.id}".`);
  }
}

function validateQuest(q: QuestDef) {
  if (!/^[a-z0-9-]{2,40}$/.test(q.id)) throw new ApiError('validation', 'Quest id must be lowercase letters, numbers or dashes.');
  if (q.title.trim().length < 2) throw new ApiError('validation', 'Give the quest a title.');
  if (!Number.isInteger(q.target) || q.target < 1 || q.target > 1000) throw new ApiError('validation', 'Target must be 1–1000.');
  if (!Number.isInteger(q.rewardCoins) || q.rewardCoins < 0 || q.rewardCoins > 5000) throw new ApiError('validation', 'Coin reward must be 0–5,000.');
  if (!Number.isInteger(q.rewardXp) || q.rewardXp < 0 || q.rewardXp > 5000) throw new ApiError('validation', 'XP reward must be 0–5,000.');
  if (!Number.isInteger(q.rewardPoints) || q.rewardPoints < 0 || q.rewardPoints > 25) throw new ApiError('validation', 'Reward points must be 0–25.');
  if ((q.cadence === 'plus' || q.cadence === 'milestone') && q.rewardPoints !== 0) {
    throw new ApiError('validation', 'Explorer Plus quests and milestones cannot award reward points — membership and purchases must never raise a reward share.');
  }
}

