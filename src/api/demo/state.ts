// Demo backend state. Lives in memory + localStorage. It stands in for the Postgres database:
// `transact()` gives all-or-nothing updates (like a DB transaction), and the ledger is append-only.

import type {
  AnimalDef, AnimalDisplay, AuditEntry, FinanceRecord, LedgerEntry, MembershipInfo, OwnedAnimal, PlayerProfile,
  PoolStatus, ProductDef, QuestDef, RewardAllocation, RewardClaim,
} from '@/types';

export const STATE_VERSION = 3;
const STORAGE_KEY = 'paw-demo-state';

export interface DemoPlayer extends PlayerProfile {
  email: string | null;
  role: 'player' | 'admin';
  lastActiveAt: string | null;
  bot: boolean;
}

export interface OwnedRow extends OwnedAnimal {
  playerId: string;
}

export interface InventoryRow {
  playerId: string;
  kind: 'cosmetic' | 'decor';
  itemId: string;
  acquiredAt: string;
  source: string;
}

export interface StoredLedger extends Omit<LedgerEntry, 'effectiveStatus'> {
  /** Server-side uniqueness key — a second posting with the same key is rejected. */
  idemKey: string | null;
}

export interface EventRow {
  id: string;
  playerId: string;
  /** checkin | care | explore | quest | purchase | seed */
  kind: string;
  sub: string | null;
  animalId: string | null;
  at: string;
  day: string;
  period: string;
  title: string;
  coins: number;
  xp: number;
  points: number;
  /** Counts toward the daily activity-point cap. */
  capped: boolean;
}

export interface OrderRow {
  id: string;
  playerId: string;
  productId: string;
  method: 'coins' | 'demo_checkout';
  pesoCentavos: number;
  coins: number;
  at: string;
  txRef: string | null;
  isDemo: true;
}

export interface MembershipRow extends Omit<MembershipInfo, 'priceCentavos' | 'isDemo' | 'plan'> {
  playerId: string;
}

export interface PoolRow {
  period: string;
  status: PoolStatus;
  maxPoolCentavos: number;
  approvedCentavos: number;
  fundedCentavos: number;
  approvedBy: string | null;
  approvedAt: string | null;
  fundedAt: string | null;
  fundingRef: string | null;
  allocatedAt: string | null;
  eligiblePlayers: number | null;
  totalPoints: number | null;
}

export interface DemoState {
  v: number;
  clockOffsetMs: number;
  sessionUserId: string | null;
  players: DemoPlayer[];
  owned: OwnedRow[];
  inventory: InventoryRow[];
  ledger: StoredLedger[];
  events: EventRow[];
  questClaims: { playerId: string; key: string; at: string }[];
  orders: OrderRow[];
  memberships: MembershipRow[];
  animals: AnimalDef[];
  products: ProductDef[];
  quests: QuestDef[];
  finance: FinanceRecord[];
  pools: PoolRow[];
  allocations: RewardAllocation[];
  claims: RewardClaim[];
  audit: AuditEntry[];
  /** One-way "friend" bookmarks. Optional so a demo saved by an earlier version keeps working. */
  friends?: { playerId: string; friendId: string; at: string }[];
  /** `${playerId}:${key}` → stored result, so retries never double-apply. */
  idem: Record<string, unknown>;
  counters: { ledger: number; event: number; claim: number; finance: number; order: number; audit: number; alloc: number; player: number };
}

export const DEFAULT_ANIMAL_DISPLAY: AnimalDisplay = { backdrop: 'meadow', frame: 'wood', pedestal: 'stone', effect: null, decor: [] };

let current: DemoState | null = null;
let seedFn: (() => DemoState) | null = null;

export function registerSeed(fn: () => DemoState) {
  seedFn = fn;
}

function persist(s: DemoState) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch {
    /* storage full or unavailable: the demo keeps working in memory */
  }
}

export function getState(): DemoState {
  if (current) return current;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DemoState;
      if (parsed.v === STATE_VERSION) {
        current = parsed;
        return current;
      }
    }
  } catch {
    /* fall through to a fresh seed */
  }
  if (!seedFn) throw new Error('Demo seed not registered');
  current = seedFn();
  persist(current);
  return current;
}

/**
 * Run `fn` against a copy of the state and commit it only if `fn` returns normally.
 * Any thrown error leaves the stored state untouched — the same guarantee as a DB transaction.
 */
export function transact<T>(fn: (draft: DemoState) => T): T {
  const draft = structuredClone(getState());
  const out = fn(draft);
  current = draft;
  persist(draft);
  return out;
}

export function resetState() {
  if (!seedFn) throw new Error('Demo seed not registered');
  current = seedFn();
  persist(current);
}

export function emptyState(): DemoState {
  return {
    v: STATE_VERSION, clockOffsetMs: 0, sessionUserId: null, players: [], owned: [], inventory: [], ledger: [], events: [],
    questClaims: [], orders: [], memberships: [], animals: [], products: [], quests: [], finance: [], pools: [], allocations: [],
    claims: [], audit: [], idem: {},
    counters: { ledger: 0, event: 0, claim: 0, finance: 0, order: 0, audit: 0, alloc: 0, player: 0 },
  };
}
