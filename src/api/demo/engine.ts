// The demo "server": all game rules, wallet postings and anti-abuse checks live here — never in a
// React component. Every function takes a draft DemoState (see `transact`) and either completes
// fully or throws an ApiError, leaving the stored state untouched.

import { addDays, dayKey, dayStartMs, periodKey, periodBounds, weekKey } from '@shared/time.ts';
import { ApiError } from '@/types';
import type {
  ActivityFeedItem, ActivityResult, ActivityStatus, AnimalDef, AnimalDisplay, CareType, CollectionEntry, Grant,
  Inventory, MembershipInfo, ProductView, QuestDef, QuestView, SeasonInfo, WalletKind,
} from '@/types';
import {
  ACTIVITY, ANIMAL_MAX_LEVEL, DAILY_ACTIVITY_POINT_CAP, DESTINATION_BY_ID, FEATURE_FLAGS, PLAYER_MAX_LEVEL,
  animalXpForLevel, checkInCoins, levelFromXp, playerXpForLevel,
} from '@/config/game';
import { COSMETIC_BY_ID, DECOR_BY_ID } from '@/config/cosmetics';
import { DAILY_QUEST_COUNT, SEASONS } from '@/config/quests';
import { EXPLORER_PLUS, FREE_PROFILE_TITLES, PLUS_PROFILE_TITLES } from '@/config/products';
import { RARITY_BY_ID, rarityRank } from '@/config/rarity';
import { hashString } from '@/lib/rng';
import { buildCollectionEntry, levelInfo, statsAt } from '@/lib/progress';
import {
  DEFAULT_ANIMAL_DISPLAY, type DemoPlayer, type DemoState, type EventRow, type OwnedRow, type StoredLedger,
} from './state';

// ═══════════════════════════════ time ═══════════════════════════════
export const nowMs = (s: DemoState) => Date.now() + s.clockOffsetMs;
export const nowIso = (s: DemoState) => new Date(nowMs(s)).toISOString();
export const setClock = (s: DemoState, ms: number) => {
  s.clockOffsetMs = ms - Date.now();
};
export const today = (s: DemoState) => dayKey(nowMs(s));

// ═══════════════════════════════ lookup ═══════════════════════════════
export function getPlayer(s: DemoState, id: string): DemoPlayer {
  const p = s.players.find((x) => x.id === id);
  if (!p) throw new ApiError('not_found', 'Player not found.');
  return p;
}

export function getActivePlayer(s: DemoState, id: string): DemoPlayer {
  const p = getPlayer(s, id);
  if (p.status === 'suspended') throw new ApiError('suspended', 'This account is suspended. Please contact support.');
  return p;
}

export function animalDef(s: DemoState, id: string): AnimalDef {
  const d = s.animals.find((a) => a.id === id);
  if (!d) throw new ApiError('not_found', 'Animal not found.');
  return d;
}

export const ownedRow = (s: DemoState, playerId: string, animalId: string) =>
  s.owned.find((o) => o.playerId === playerId && o.animalId === animalId) ?? null;

export const ownedOf = (s: DemoState, playerId: string) => s.owned.filter((o) => o.playerId === playerId);

export function audit(s: DemoState, actor: string, action: string, target: string, detail: string) {
  s.counters.audit += 1;
  s.audit.push({ id: `aud_${String(s.counters.audit).padStart(6, '0')}`, at: nowIso(s), actor, action, target, detail });
}

// ═══════════════════════════════ ledger ═══════════════════════════════
export function balanceOf(s: DemoState, playerId: string, wallet: WalletKind): number {
  let n = 0;
  for (const e of s.ledger) if (e.playerId === playerId && e.wallet === wallet && e.status === 'posted') n += e.amount;
  return n;
}

export interface PostParams {
  playerId: string;
  wallet: WalletKind;
  amount: number;
  kind: string;
  reason: string;
  createdBy?: string;
  idemKey?: string;
  reversesId?: string;
}

/** The ONLY way money-like balances change. Append-only: entries are never edited or deleted. */
export function postLedger(s: DemoState, p: PostParams): StoredLedger {
  if (!Number.isSafeInteger(p.amount) || p.amount === 0) throw new ApiError('validation', 'Amount must be a non-zero whole number.');
  if (!p.reason.trim()) throw new ApiError('validation', 'Every wallet change needs a reason.');
  if (p.idemKey && s.ledger.some((e) => e.playerId === p.playerId && e.idemKey === p.idemKey)) {
    throw new ApiError('conflict', 'This transaction has already been recorded.');
  }
  const before = balanceOf(s, p.playerId, p.wallet);
  if (before + p.amount < 0) {
    throw new ApiError(p.wallet === 'coins' ? 'not_enough_coins' : 'validation', p.wallet === 'coins' ? 'Not enough Game Coins.' : 'Not enough Reward Balance.');
  }
  s.counters.ledger += 1;
  const n = s.counters.ledger;
  const stamp = dayKey(nowMs(s)).replaceAll('-', '');
  const entry: StoredLedger = {
    id: `led_${String(n).padStart(6, '0')}`,
    txRef: `${p.wallet === 'coins' ? 'GC' : 'RW'}-${stamp}-${String(n).padStart(6, '0')}`,
    wallet: p.wallet,
    playerId: p.playerId,
    amount: p.amount,
    balanceAfter: before + p.amount,
    kind: p.kind,
    reason: p.reason,
    status: 'posted',
    reversesId: p.reversesId ?? null,
    createdAt: nowIso(s),
    createdBy: p.createdBy ?? 'system',
    isDemo: true,
    idemKey: p.idemKey ?? null,
  };
  s.ledger.push(entry);
  return entry;
}

export function ledgerView(s: DemoState, entries: StoredLedger[]) {
  const reversed = new Set(s.ledger.filter((e) => e.reversesId).map((e) => e.reversesId));
  return entries.map(({ idemKey: _k, ...e }) => ({ ...e, effectiveStatus: reversed.has(e.id) ? ('reversed' as const) : e.status }));
}

// ═══════════════════════════════ levels & profile ═══════════════════════════════
export { levelInfo, statsAt };

export function membershipOf(s: DemoState, playerId: string): MembershipInfo {
  const m = s.memberships.find((x) => x.playerId === playerId);
  const base: MembershipInfo = {
    active: false, plan: null, priceCentavos: EXPLORER_PLUS.pricePerMonthCentavos, renewsAt: null,
    cancelAtPeriodEnd: false, startedAt: null, isDemo: true,
  };
  if (!m || !m.active) return base;
  // Demo clock: roll the term forward (no payment is ever taken) or end it when cancelled.
  while (nowMs(s) >= new Date(m.renewsAt ?? 0).getTime()) {
    if (m.cancelAtPeriodEnd) {
      m.active = false;
      return base;
    }
    m.renewsAt = new Date(new Date(m.renewsAt!).getTime() + EXPLORER_PLUS.periodDays * 86_400_000).toISOString();
  }
  return { ...base, active: true, plan: 'explorer_plus', renewsAt: m.renewsAt, cancelAtPeriodEnd: m.cancelAtPeriodEnd, startedAt: m.startedAt };
}

export const isPlus = (s: DemoState, playerId: string) => membershipOf(s, playerId).active;

export function profileOf(s: DemoState, p: DemoPlayer) {
  const { email: _e, role: _r, lastActiveAt: _l, bot: _b, ...profile } = p;
  return { ...profile, level: levelInfo(p.xp).level, streak: currentStreak(s, p.id), plus: isPlus(s, p.id) };
}

export function addPlayerXp(p: DemoPlayer, xp: number): { from: number; to: number } | undefined {
  if (xp <= 0) return undefined;
  const from = levelFromXp(p.xp, playerXpForLevel, PLAYER_MAX_LEVEL);
  p.xp += xp;
  const to = levelFromXp(p.xp, playerXpForLevel, PLAYER_MAX_LEVEL);
  p.level = to;
  return to > from ? { from, to } : undefined;
}

export function addAnimalXp(row: OwnedRow, xp: number): { from: number; to: number } | undefined {
  if (xp <= 0) return undefined;
  const from = row.level;
  row.xp += xp;
  row.level = levelFromXp(row.xp, animalXpForLevel, ANIMAL_MAX_LEVEL);
  return row.level > from ? { from, to: row.level } : undefined;
}

// ═══════════════════════════════ collection ═══════════════════════════════
export function entryFor(s: DemoState, playerId: string, def: AnimalDef): CollectionEntry {
  const owned = ownedRow(s, playerId, def.id);
  const player = getPlayer(s, playerId);
  return buildCollectionEntry(
    def,
    owned ? { animalId: owned.animalId, level: owned.level, xp: owned.xp, acquiredAt: owned.acquiredAt, source: owned.source, display: owned.display } : null,
    player.level,
    s.products,
  );
}

export function collectionScore(s: DemoState, playerId: string): number {
  return ownedOf(s, playerId).reduce((n, o) => {
    const def = s.animals.find((a) => a.id === o.animalId);
    return n + (def ? RARITY_BY_ID[def.rarity].collectionScore : 0);
  }, 0);
}

export function grantAnimal(s: DemoState, playerId: string, animalId: string, source: OwnedRow['source']): boolean {
  if (ownedRow(s, playerId, animalId)) return false;
  s.owned.push({
    playerId, animalId, level: 1, xp: 0, acquiredAt: nowIso(s), source,
    display: { ...DEFAULT_ANIMAL_DISPLAY, decor: [] },
  });
  const p = getPlayer(s, playerId);
  if (!p.featuredAnimalId) p.featuredAnimalId = animalId;
  if (!p.avatarAnimalId) p.avatarAnimalId = animalId;
  return true;
}

export const ownsCosmetic = (s: DemoState, playerId: string, id: string) =>
  !!COSMETIC_BY_ID[id]?.free || s.inventory.some((i) => i.playerId === playerId && i.kind === 'cosmetic' && i.itemId === id);
export const ownsDecor = (s: DemoState, playerId: string, id: string) =>
  s.inventory.some((i) => i.playerId === playerId && i.kind === 'decor' && i.itemId === id);

export function ownsGrant(s: DemoState, playerId: string, g: Grant): boolean {
  if (g.kind === 'animal') return !!ownedRow(s, playerId, g.id);
  return g.kind === 'cosmetic' ? ownsCosmetic(s, playerId, g.id) : ownsDecor(s, playerId, g.id);
}

export function grantItem(s: DemoState, playerId: string, g: Grant, source: string): string | null {
  if (ownsGrant(s, playerId, g)) return null;
  if (g.kind === 'animal') {
    grantAnimal(s, playerId, g.id, source === 'coins' ? 'coins' : source === 'reward' ? 'reward' : 'purchase');
    return animalDef(s, g.id).name;
  }
  s.inventory.push({ playerId, kind: g.kind, itemId: g.id, acquiredAt: nowIso(s), source });
  return g.kind === 'cosmetic' ? COSMETIC_BY_ID[g.id]?.name ?? g.id : DECOR_BY_ID[g.id]?.name ?? g.id;
}

export function inventoryOf(s: DemoState, playerId: string): Inventory {
  const rows = s.inventory.filter((i) => i.playerId === playerId);
  return {
    cosmetics: rows.filter((r) => r.kind === 'cosmetic').map((r) => r.itemId),
    decor: rows.filter((r) => r.kind === 'decor').map((r) => r.itemId),
  };
}

export function applyDisplay(s: DemoState, playerId: string, animalId: string, patch: Partial<AnimalDisplay>): OwnedRow {
  const row = ownedRow(s, playerId, animalId);
  if (!row) throw new ApiError('forbidden', 'You can only customise animals you have collected.');
  const plus = isPlus(s, playerId);
  const next: AnimalDisplay = { ...row.display, ...patch };
  const check = (id: string | null, slot: 'backdrop' | 'frame' | 'pedestal' | 'effect') => {
    if (id === null) return;
    const c = COSMETIC_BY_ID[id];
    if (!c || c.slot !== slot) throw new ApiError('validation', `Unknown ${slot}.`);
    if (c.plusOnly && !plus) throw new ApiError('forbidden', `${c.name} is for Explorer Plus members.`);
    if (!ownsCosmetic(s, playerId, id) && !(c.plusOnly && plus)) throw new ApiError('forbidden', `You don't own ${c.name} yet.`);
  };
  check(next.backdrop, 'backdrop');
  check(next.frame, 'frame');
  check(next.pedestal, 'pedestal');
  check(next.effect, 'effect');
  for (const id of next.decor) if (!ownsDecor(s, playerId, id)) throw new ApiError('forbidden', 'You don\'t own that habitat pack yet.');
  row.display = next;
  return row;
}

// ═══════════════════════════════ events, points, streaks ═══════════════════════════════
export function addEvent(s: DemoState, e: Omit<EventRow, 'id' | 'at' | 'day' | 'period'> & { at?: string }): EventRow {
  s.counters.event += 1;
  const at = e.at ?? nowIso(s);
  const ms = new Date(at).getTime();
  const row: EventRow = { ...e, id: `evt_${String(s.counters.event).padStart(6, '0')}`, at, day: dayKey(ms), period: periodKey(ms) };
  s.events.push(row);
  const p = s.players.find((x) => x.id === e.playerId);
  if (p) p.lastActiveAt = at;
  return row;
}

export function pointsInPeriod(s: DemoState, playerId: string, period: string): number {
  let n = 0;
  for (const e of s.events) if (e.playerId === playerId && e.period === period) n += e.points;
  return n;
}

export function pointsToday(s: DemoState, playerId: string): number {
  const d = today(s);
  let n = 0;
  for (const e of s.events) if (e.playerId === playerId && e.day === d && e.capped) n += e.points;
  return n;
}

function hasEvent(s: DemoState, playerId: string, kind: string, day: string): boolean {
  return s.events.some((e) => e.playerId === playerId && e.kind === kind && e.day === day);
}

function streakEndingOn(s: DemoState, playerId: string, lastDay: string): number {
  const days = new Set(s.events.filter((e) => e.playerId === playerId && e.kind === 'checkin').map((e) => e.day));
  let n = 0;
  let d = lastDay;
  while (days.has(d) && n < 400) {
    n += 1;
    d = addDays(d, -1);
  }
  return n;
}

export function currentStreak(s: DemoState, playerId: string): number {
  const d = today(s);
  return hasEvent(s, playerId, 'checkin', d) ? streakEndingOn(s, playerId, d) : streakEndingOn(s, playerId, addDays(d, -1));
}

// ═══════════════════════════════ rewards for activities ═══════════════════════════════
interface RewardParams {
  playerId: string;
  kind: string;
  sub: string | null;
  title: string;
  message: string;
  animalId?: string;
  coins: number;
  xp: number;
  animalXp?: number;
  points: number;
  /** Counts toward (and is limited by) the daily activity-point cap. */
  capped: boolean;
  ledgerKind: string;
  reason: string;
  idemKey?: string;
}

export function applyReward(s: DemoState, r: RewardParams): ActivityResult {
  const player = getActivePlayer(s, r.playerId);
  let points = r.points;
  let pointsCapped = false;
  if (r.capped) {
    const room = Math.max(0, DAILY_ACTIVITY_POINT_CAP - pointsToday(s, r.playerId));
    points = Math.min(r.points, room);
    pointsCapped = points < r.points;
  }
  let ledgerRef: string | null = null;
  if (r.coins > 0) {
    ledgerRef = postLedger(s, { playerId: r.playerId, wallet: 'coins', amount: r.coins, kind: r.ledgerKind, reason: r.reason, idemKey: r.idemKey }).txRef;
  }
  const playerLevelUp = addPlayerXp(player, r.xp);
  let animalLevelUp: ActivityResult['animalLevelUp'];
  if (r.animalId && r.animalXp) {
    const row = ownedRow(s, r.playerId, r.animalId);
    const up = row ? addAnimalXp(row, r.animalXp) : undefined;
    if (up) animalLevelUp = { animalId: r.animalId, ...up };
  }
  const ev = addEvent(s, {
    playerId: r.playerId, kind: r.kind, sub: r.sub, animalId: r.animalId ?? null, title: r.title,
    coins: r.coins, xp: r.xp, points, capped: r.capped,
  });
  return {
    eventId: ev.id, kind: r.kind, coins: r.coins, xp: r.xp, animalXp: r.animalXp ?? 0, points, pointsCapped,
    playerLevelUp, animalLevelUp, ledgerRef, message: r.message, replayed: false,
  };
}

export function doCheckIn(s: DemoState, playerId: string): ActivityResult {
  const day = today(s);
  if (hasEvent(s, playerId, 'checkin', day)) throw new ApiError('already_done', "You've already checked in today. Come back tomorrow!");
  const streak = streakEndingOn(s, playerId, addDays(day, -1)) + 1;
  const coins = checkInCoins(streak);
  const res = applyReward(s, {
    playerId, kind: 'checkin', sub: null, title: `Daily check-in · day ${streak}`, coins, xp: ACTIVITY.checkin.xp,
    points: ACTIVITY.checkin.points, capped: true, ledgerKind: 'checkin_reward',
    reason: `Daily check-in (day ${streak} streak)`, message: streak > 1 ? `${streak}-day streak! Welcome back.` : 'Welcome to the zoo!',
  });
  return { ...res, streak };
}

const CARE_VERB: Record<CareType, string> = { feed: 'enjoyed a tasty snack', play: 'had a blast playing', groom: 'feels fresh and fluffy' };
const CARE_TITLE: Record<CareType, string> = { feed: 'Fed', play: 'Played with', groom: 'Groomed' };

export function careDoneToday(s: DemoState, playerId: string, animalId: string, type: CareType): boolean {
  const d = today(s);
  return s.events.some((e) => e.playerId === playerId && e.kind === 'care' && e.sub === type && e.animalId === animalId && e.day === d);
}

export function doCare(s: DemoState, playerId: string, animalId: string, type: CareType): ActivityResult {
  if (!['feed', 'play', 'groom'].includes(type)) throw new ApiError('validation', 'Unknown care activity.');
  const row = ownedRow(s, playerId, animalId);
  if (!row) throw new ApiError('forbidden', 'You can only care for animals in your collection.');
  const def = animalDef(s, animalId);
  if (careDoneToday(s, playerId, animalId, type)) {
    throw new ApiError('already_done', `${def.name} has already been ${type === 'feed' ? 'fed' : type === 'play' ? 'played with' : 'groomed'} today.`);
  }
  return applyReward(s, {
    playerId, kind: 'care', sub: type, animalId, title: `${CARE_TITLE[type]} ${def.name}`,
    coins: ACTIVITY.care.coins, xp: ACTIVITY.care.xp, animalXp: ACTIVITY.care.animalXp[type], points: ACTIVITY.care.points,
    capped: true, ledgerKind: 'care_reward', reason: `${CARE_TITLE[type]} ${def.name}`, message: `${def.name} ${CARE_VERB[type]}!`,
  });
}

export function doCareAll(s: DemoState, playerId: string): ActivityResult {
  if (!isPlus(s, playerId)) throw new ApiError('forbidden', '“Care for everyone” is an Explorer Plus convenience.');
  const types: CareType[] = ['feed', 'play', 'groom'];
  const results: ActivityResult[] = [];
  for (const o of ownedOf(s, playerId)) {
    for (const t of types) if (!careDoneToday(s, playerId, o.animalId, t)) results.push(doCare(s, playerId, o.animalId, t));
  }
  if (results.length === 0) throw new ApiError('already_done', 'Everyone has already been cared for today.');
  return {
    eventId: results[results.length - 1].eventId, kind: 'care', message: `Cared for your animals (${results.length} activities).`, replayed: false,
    coins: results.reduce((n, r) => n + r.coins, 0), xp: results.reduce((n, r) => n + r.xp, 0),
    animalXp: results.reduce((n, r) => n + r.animalXp, 0), points: results.reduce((n, r) => n + r.points, 0),
    pointsCapped: results.some((r) => r.pointsCapped), ledgerRef: results[results.length - 1].ledgerRef,
    playerLevelUp: results.find((r) => r.playerLevelUp)?.playerLevelUp, animalLevelUp: results.find((r) => r.animalLevelUp)?.animalLevelUp,
  };
}

export function doExplore(s: DemoState, playerId: string, destinationId: string, animalId: string): ActivityResult {
  const dest = DESTINATION_BY_ID[destinationId];
  if (!dest) throw new ApiError('validation', 'Unknown destination.');
  const row = ownedRow(s, playerId, animalId);
  if (!row) throw new ApiError('forbidden', 'Choose an animal from your collection.');
  const d = today(s);
  if (s.events.some((e) => e.playerId === playerId && e.kind === 'explore' && e.sub === destinationId && e.day === d)) {
    throw new ApiError('already_done', `You've already explored ${dest.name} today.`);
  }
  const def = animalDef(s, animalId);
  const stat = statsAt(def, row.level)[dest.stat];
  const coins = dest.baseCoins + Math.floor(stat * ACTIVITY.explore.statCoinFactor);
  return applyReward(s, {
    playerId, kind: 'explore', sub: destinationId, animalId, title: `${def.name} explored ${dest.name}`,
    coins, xp: ACTIVITY.explore.xp, animalXp: ACTIVITY.explore.animalXp, points: ACTIVITY.explore.points, capped: true,
    ledgerKind: 'explore_reward', reason: `Exploration: ${dest.name} with ${def.name}`,
    message: `${def.name} came back from ${dest.name} with ${coins} coins!`,
  });
}

export function activityStatus(s: DemoState, playerId: string): ActivityStatus {
  const day = today(s);
  const care: ActivityStatus['care'] = {};
  const explore: ActivityStatus['explore'] = {};
  for (const e of s.events) {
    if (e.playerId !== playerId || e.day !== day) continue;
    if (e.kind === 'care' && e.animalId && e.sub) (care[e.animalId] ??= {})[e.sub as CareType] = true;
    if (e.kind === 'explore' && e.sub) explore[e.sub] = true;
  }
  const checkedIn = hasEvent(s, playerId, 'checkin', day);
  const streak = currentStreak(s, playerId);
  return {
    day, checkedIn, streak, nextCheckInCoins: checkInCoins(streak + 1),
    pointsToday: pointsToday(s, playerId), pointsCap: DAILY_ACTIVITY_POINT_CAP, care, explore,
  };
}

// ═══════════════════════════════ quests ═══════════════════════════════
const metricCount = (events: EventRow[], f: (e: EventRow) => boolean) => events.reduce((n, e) => n + (f(e) ? 1 : 0), 0);
const distinctDays = (events: EventRow[], f: (e: EventRow) => boolean) => new Set(events.filter(f).map((e) => e.day)).size;

function metricValue(s: DemoState, playerId: string, metric: QuestDef['metric'], startMs: number, endMs: number): number {
  const events = s.events.filter((e) => {
    if (e.playerId !== playerId) return false;
    const t = new Date(e.at).getTime();
    return t >= startMs && t < endMs;
  });
  switch (metric) {
    case 'checkin': return metricCount(events, (e) => e.kind === 'checkin');
    case 'checkin_days': return distinctDays(events, (e) => e.kind === 'checkin');
    case 'care_feed': return metricCount(events, (e) => e.kind === 'care' && e.sub === 'feed');
    case 'care_play': return metricCount(events, (e) => e.kind === 'care' && e.sub === 'play');
    case 'care_groom': return metricCount(events, (e) => e.kind === 'care' && e.sub === 'groom');
    case 'care_any': return metricCount(events, (e) => e.kind === 'care');
    case 'care_days': return distinctDays(events, (e) => e.kind === 'care');
    case 'explore': return metricCount(events, (e) => e.kind === 'explore');
    case 'animals_owned': return ownedOf(s, playerId).length;
    case 'rare_owned': return ownedOf(s, playerId).filter((o) => rarityRank(animalDef(s, o.animalId).rarity) >= 3).length;
    case 'max_animal_level': return Math.max(0, ...ownedOf(s, playerId).map((o) => o.level));
    case 'player_level': return levelInfo(getPlayer(s, playerId).xp).level;
  }
}

export function activeSeason(s: DemoState): SeasonInfo | null {
  const t = nowMs(s);
  return SEASONS.find((x) => t >= new Date(x.startsAt).getTime() && t <= new Date(x.endsAt).getTime()) ?? null;
}

export function questsFor(s: DemoState, playerId: string): QuestView[] {
  const t = nowMs(s);
  const day = dayKey(t);
  const wk = weekKey(t);
  const plus = isPlus(s, playerId);
  const claimed = new Set(s.questClaims.filter((c) => c.playerId === playerId).map((c) => c.key));
  const out: QuestView[] = [];

  const make = (def: QuestDef, instanceKey: string, startMs: number, endMs: number, locked = false) => {
    const progress = Math.min(def.target, metricValue(s, playerId, def.metric, startMs, endMs));
    let status: QuestView['status'] = progress >= def.target ? 'claimable' : 'in_progress';
    if (claimed.has(instanceKey)) status = 'claimed';
    else if (locked) status = 'locked';
    out.push({ instanceKey, def, progress, target: def.target, status, endsAt: Number.isFinite(endMs) ? new Date(endMs).toISOString() : null });
  };

  const active = s.quests.filter((q) => q.active);
  const dayStart = dayStartMs(day);
  const dayEnd = dayStartMs(addDays(day, 1));

  active
    .filter((q) => q.cadence === 'daily')
    .map((q) => ({ q, h: hashString(`${day}:${q.id}`) }))
    .sort((a, b) => a.h - b.h)
    .slice(0, DAILY_QUEST_COUNT)
    .forEach(({ q }) => make(q, `d:${day}:${q.id}`, dayStart, dayEnd));

  active.filter((q) => q.cadence === 'plus').forEach((q) => make(q, `p:${day}:${q.id}`, dayStart, dayEnd, !plus));
  active.filter((q) => q.cadence === 'weekly').forEach((q) => make(q, `w:${wk}:${q.id}`, dayStartMs(wk), dayStartMs(addDays(wk, 7))));

  const season = activeSeason(s);
  if (season) {
    active.filter((q) => q.cadence === 'seasonal' && q.seasonId === season.id).forEach((q) =>
      make(q, `s:${season.id}:${q.id}`, new Date(season.startsAt).getTime(), new Date(season.endsAt).getTime()),
    );
  }
  active.filter((q) => q.cadence === 'milestone').forEach((q) => make(q, `m:${q.id}`, 0, Number.POSITIVE_INFINITY));
  return out;
}

export function claimQuest(s: DemoState, playerId: string, instanceKey: string): ActivityResult {
  const view = questsFor(s, playerId).find((q) => q.instanceKey === instanceKey);
  if (!view) throw new ApiError('not_found', 'That quest is no longer available.');
  if (view.status === 'claimed') throw new ApiError('already_done', 'You have already claimed this reward.');
  if (view.status === 'locked') throw new ApiError('forbidden', 'This quest is for Explorer Plus members.');
  if (view.status !== 'claimable') throw new ApiError('validation', 'This quest is not complete yet.');
  const d = view.def;
  // Fair-play invariants, enforced server-side regardless of what an admin typed into a quest:
  const points = d.cadence === 'plus' || d.cadence === 'milestone' ? 0 : d.rewardPoints;
  s.questClaims.push({ playerId, key: instanceKey, at: nowIso(s) });
  const res = applyReward(s, {
    playerId, kind: 'quest', sub: d.id, title: `Quest complete: ${d.title}`, coins: d.rewardCoins, xp: d.rewardXp, points,
    capped: false, ledgerKind: 'quest_reward', reason: `Quest reward: ${d.title}`, idemKey: `quest:${instanceKey}`,
    message: `Quest complete — ${d.title}!`,
  });
  if (d.rewardItem) {
    const name = grantItem(s, playerId, d.rewardItem, 'reward');
    if (name) res.message += ` You unlocked ${name}.`;
  }
  return res;
}

// ═══════════════════════════════ marketplace ═══════════════════════════════
export function productViews(s: DemoState, playerId: string): ProductView[] {
  return s.products
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((p) => {
      const ownedCount = p.grants.filter((g) => ownsGrant(s, playerId, g)).length;
      return { ...p, ownedCount, totalCount: p.grants.length, fullyOwned: p.grants.length > 0 && ownedCount === p.grants.length };
    });
}

function orderFor(s: DemoState, playerId: string, productId: string, method: 'coins' | 'demo_checkout', pesoCentavos: number, coins: number, txRef: string | null) {
  s.counters.order += 1;
  const id = `ord_${String(s.counters.order).padStart(6, '0')}`;
  s.orders.push({ id, playerId, productId, method, pesoCentavos, coins, at: nowIso(s), txRef, isDemo: true });
  return id;
}

export function buyWithCoins(s: DemoState, playerId: string, productId: string) {
  const player = getActivePlayer(s, playerId);
  const product = s.products.find((p) => p.id === productId && p.active);
  if (!product) throw new ApiError('not_found', 'That item is not available.');
  if (product.coinPrice == null) throw new ApiError('validation', 'This item is not sold for Game Coins.');
  if (product.grants.every((g) => ownsGrant(s, playerId, g))) throw new ApiError('already_done', 'You already own everything in this item.');
  for (const g of product.grants) {
    if (g.kind === 'animal' && !ownsGrant(s, playerId, g)) {
      const def = animalDef(s, g.id);
      if (player.level < def.acquisition.minPlayerLevel) throw new ApiError('level_locked', `${def.name} unlocks at player level ${def.acquisition.minPlayerLevel}.`);
    }
  }
  const tx = postLedger(s, {
    playerId, wallet: 'coins', amount: -product.coinPrice, kind: 'purchase', reason: `Bought ${product.name} with Game Coins`,
  });
  const granted = product.grants.map((g) => grantItem(s, playerId, g, 'coins')).filter((x): x is string => !!x);
  orderFor(s, playerId, productId, 'coins', 0, product.coinPrice, tx.txRef);
  addEvent(s, { playerId, kind: 'purchase', sub: productId, animalId: null, title: `Collected ${product.name}`, coins: -product.coinPrice, xp: 0, points: 0, capped: false });
  return { txRef: tx.txRef, granted };
}

export function buyWithPesosDemo(s: DemoState, playerId: string, productId: string) {
  getActivePlayer(s, playerId);
  if (FEATURE_FLAGS.paymentsEnabled) throw new ApiError('unsupported', 'Live checkout is not part of the demo backend.');
  const product = s.products.find((p) => p.id === productId && p.active);
  if (!product) throw new ApiError('not_found', 'That item is not available.');
  if (product.pesoCentavos == null) throw new ApiError('validation', 'This item is not sold for pesos.');
  if (product.grants.every((g) => ownsGrant(s, playerId, g))) throw new ApiError('already_done', 'You already own everything in this item.');
  const granted = product.grants.map((g) => grantItem(s, playerId, g, 'purchase')).filter((x): x is string => !!x);
  // Deliberately NO ledger entry, NO revenue record and NO reward points: a demo checkout is not a payment.
  const orderId = orderFor(s, playerId, productId, 'demo_checkout', product.pesoCentavos, 0, null);
  addEvent(s, { playerId, kind: 'purchase', sub: productId, animalId: null, title: `Demo checkout: ${product.name}`, coins: 0, xp: 0, points: 0, capped: false });
  return { orderId, granted, demo: true };
}

export function acquireAnimalWithCoins(s: DemoState, playerId: string, animalId: string): CollectionEntry {
  const player = getActivePlayer(s, playerId);
  const def = animalDef(s, animalId);
  if (!def.active) throw new ApiError('not_found', 'That animal is not available.');
  if (ownedRow(s, playerId, animalId)) throw new ApiError('already_done', `${def.name} is already in your collection.`);
  if (player.level < def.acquisition.minPlayerLevel) throw new ApiError('level_locked', `${def.name} unlocks at player level ${def.acquisition.minPlayerLevel}.`);
  const tx = postLedger(s, { playerId, wallet: 'coins', amount: -def.acquisition.coinPrice, kind: 'animal_purchase', reason: `Collected ${def.name} with Game Coins` });
  grantAnimal(s, playerId, animalId, 'coins');
  orderFor(s, playerId, `animal:${animalId}`, 'coins', 0, def.acquisition.coinPrice, tx.txRef);
  addEvent(s, { playerId, kind: 'purchase', sub: animalId, animalId, title: `Collected ${def.name}`, coins: -def.acquisition.coinPrice, xp: 0, points: 0, capped: false });
  return entryFor(s, playerId, def);
}

export function subscribePlus(s: DemoState, playerId: string): MembershipInfo {
  getActivePlayer(s, playerId);
  if (isPlus(s, playerId)) throw new ApiError('already_done', 'Explorer Plus is already active.');
  const start = nowMs(s);
  const renews = new Date(start + EXPLORER_PLUS.periodDays * 86_400_000).toISOString();
  const existing = s.memberships.find((m) => m.playerId === playerId);
  const row = { playerId, active: true, startedAt: new Date(start).toISOString(), renewsAt: renews, cancelAtPeriodEnd: false };
  if (existing) Object.assign(existing, row);
  else s.memberships.push(row);
  orderFor(s, playerId, 'membership:explorer_plus', 'demo_checkout', EXPLORER_PLUS.pricePerMonthCentavos, 0, null);
  return membershipOf(s, playerId);
}

export function cancelPlus(s: DemoState, playerId: string): MembershipInfo {
  const m = s.memberships.find((x) => x.playerId === playerId);
  if (!m || !isPlus(s, playerId)) throw new ApiError('validation', 'There is no active membership to cancel.');
  m.cancelAtPeriodEnd = true;
  return membershipOf(s, playerId);
}

export function allowedTitles(s: DemoState, playerId: string): string[] {
  return isPlus(s, playerId) ? [...FREE_PROFILE_TITLES, ...PLUS_PROFILE_TITLES] : FREE_PROFILE_TITLES;
}

// ═══════════════════════════════ feeds ═══════════════════════════════
export function recentFeed(s: DemoState, playerId: string, limit = 8): ActivityFeedItem[] {
  return s.events
    .filter((e) => e.playerId === playerId && e.kind !== 'seed')
    .slice(-limit)
    .reverse()
    .map((e) => ({ id: e.id, at: e.at, kind: e.kind, title: e.title, coins: e.coins, xp: e.xp, points: e.points }));
}

export function periodBoundsIso(period: string) {
  const b = periodBounds(period);
  return { start: new Date(b.startMs).toISOString(), end: new Date(b.endMs - 1).toISOString() };
}
