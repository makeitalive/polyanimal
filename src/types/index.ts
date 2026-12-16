// Domain types shared by the UI, the demo backend and the Supabase adapter.
// Money is ALWAYS integer centavos (₱1.00 = 100). Game Coins are whole numbers.

import type { FinanceKind, FinanceStatus, PoolStatus } from '@shared/rewards.ts';
export type { FinanceKind, FinanceStatus, PoolStatus };

// ---------------------------------------------------------------------------------------------
// Animals
// ---------------------------------------------------------------------------------------------
export type Rarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary';
export type Habitat = 'savanna' | 'forest' | 'polar' | 'wetland';
export type StatKey = 'vitality' | 'agility' | 'charm' | 'curiosity';
export type Stats = Record<StatKey, number>;
export type CareType = 'feed' | 'play' | 'groom';

export interface AnimalClip {
  /** Stable key used by `careClips`. */
  id: string;
  /** Exact animation name inside the .glb file. */
  name: string;
  label: string;
}

export interface AnimalDef {
  id: string;
  name: string;
  species: string;
  /** Short tagline shown on cards. */
  title: string;
  rarity: Rarity;
  habitat: Habitat;
  description: string;
  funFact: string;
  /**
   * Optional 2-D picture. When present it is shown as-is (never stretched). Leave undefined to
   * render the animal straight from its 3-D model instead.
   */
  image?: string;
  /** Path of the .glb inside /public (no leading slash). `null` → clean placeholder. */
  model: string | null;
  clips: AnimalClip[];
  /** Which clip plays for each care activity (falls back to idle). */
  careClips: Partial<Record<CareType, string>>;
  /**
   * Optional override for how the animal behaves in the 3-D zoo. By default this is worked out from
   * `clips` (walk/waddle/crawl/scoot = moving, eat/peck = eating, everything else = a "show-off").
   * Values are clip ids from `clips`.
   */
  zoo?: { move?: string; eat?: string };
  baseStats: Stats;
  /** Stat gained per level above 1. */
  growth: Stats;
  acquisition: {
    coinPrice: number;
    minPlayerLevel: number;
    /** Offered as a free starter choice for new players. */
    starter?: boolean;
  };
  active: boolean;
}

export interface AnimalDisplay {
  backdrop: string;
  frame: string;
  pedestal: string;
  effect: string | null;
  decor: string[];
}

export interface OwnedAnimal {
  animalId: string;
  level: number;
  xp: number;
  acquiredAt: string;
  source: 'starter' | 'coins' | 'purchase' | 'bundle' | 'reward';
  display: AnimalDisplay;
}

export interface CollectionEntry {
  def: AnimalDef;
  owned: OwnedAnimal | null;
  /** Stats at the animal's current level (or base stats when not owned). */
  stats: Stats;
  xpIntoLevel: number;
  xpForNext: number | null; // null at max level
  /** Whether the player meets the level requirement to collect with Game Coins. */
  unlocked: boolean;
  /** Optional peso product that grants this animal (a convenience shortcut, never required). */
  pesoProductId: string | null;
  pesoCentavos: number | null;
}

// ---------------------------------------------------------------------------------------------
// Cosmetics, decoration, marketplace
// ---------------------------------------------------------------------------------------------
export type CosmeticSlot = 'backdrop' | 'frame' | 'pedestal' | 'effect';

export interface CosmeticDef {
  id: string;
  slot: CosmeticSlot;
  name: string;
  description: string;
  /** Swatch colours for previews (display only — animal models are never recoloured). */
  colors: string[];
  /** Everyone owns the free defaults. */
  free?: boolean;
  /** Usable while an Explorer Plus membership is active. */
  plusOnly?: boolean;
}

export interface DecorPiece {
  /** Path inside /public. */
  model: string;
  /** Position around the animal: angle in degrees (0 = right, 90 = toward camera, 270 = behind). */
  angle: number;
  /** Distance from centre in multiples of the animal's radius. */
  radius: number;
  scale?: number;
  rotation?: number;
}

export interface DecorPackDef {
  id: string;
  name: string;
  description: string;
  pieces: DecorPiece[];
}

export type ProductType = 'animal' | 'bundle' | 'cosmetic' | 'cosmetic_bundle' | 'decor' | 'membership';
export interface Grant {
  kind: 'animal' | 'cosmetic' | 'decor';
  id: string;
}
export interface ProductDef {
  id: string;
  type: ProductType;
  name: string;
  description: string;
  pesoCentavos: number | null;
  coinPrice: number | null;
  grants: Grant[];
  badge?: string;
  active: boolean;
  sortOrder: number;
}
export interface ProductView extends ProductDef {
  /** How many of the granted items the player already owns. */
  ownedCount: number;
  totalCount: number;
  fullyOwned: boolean;
}

export interface Inventory {
  cosmetics: string[];
  decor: string[];
}

// ---------------------------------------------------------------------------------------------
// Player, levels, session
// ---------------------------------------------------------------------------------------------
export interface Session {
  userId: string;
  email: string | null;
  displayName: string;
  role: 'player' | 'admin';
  mode: 'demo' | 'supabase';
}

export interface BackendInfo {
  mode: 'demo' | 'supabase';
  /** Live payment processing. Always false until compliance review is complete. */
  paymentsEnabled: boolean;
  /** Demo mode only: lets "Buy" buttons grant content WITHOUT taking any payment. */
  demoCheckout: boolean;
  /** Live cash payouts. Always false until compliance review is complete. */
  payoutsEnabled: boolean;
}

export interface PlayerProfile {
  id: string;
  /** Player asked for account verification (needed before a reward claim). */
  verificationRequested?: boolean;
  displayName: string;
  avatarAnimalId: string | null;
  title: string;
  xp: number;
  level: number;
  createdAt: string;
  verified: boolean;
  status: 'active' | 'suspended';
  featuredAnimalId: string | null;
  streak: number;
  plus: boolean;
}

export interface LevelInfo {
  level: number;
  xp: number;
  xpIntoLevel: number;
  xpForNext: number | null;
  pct: number;
}

// ---------------------------------------------------------------------------------------------
// Activities & quests
// ---------------------------------------------------------------------------------------------
export interface DestinationDef {
  id: string;
  name: string;
  description: string;
  stat: StatKey;
  baseCoins: number;
  habitat: Habitat;
}

export interface ActivityStatus {
  day: string;
  checkedIn: boolean;
  streak: number;
  nextCheckInCoins: number;
  pointsToday: number;
  pointsCap: number;
  care: Record<string, Partial<Record<CareType, boolean>>>;
  explore: Record<string, boolean>;
}

export interface ActivityResult {
  eventId: string;
  kind: string;
  coins: number;
  xp: number;
  animalXp: number;
  points: number;
  pointsCapped: boolean;
  streak?: number;
  playerLevelUp?: { from: number; to: number };
  animalLevelUp?: { animalId: string; from: number; to: number };
  ledgerRef: string | null;
  message: string;
  replayed: boolean;
}

export type QuestCadence = 'daily' | 'weekly' | 'seasonal' | 'milestone' | 'plus';
export type QuestMetric =
  | 'checkin' | 'checkin_days' | 'care_feed' | 'care_play' | 'care_groom' | 'care_any' | 'care_days'
  | 'explore' | 'animals_owned' | 'rare_owned' | 'max_animal_level' | 'player_level';

export interface QuestDef {
  id: string;
  cadence: QuestCadence;
  title: string;
  description: string;
  metric: QuestMetric;
  target: number;
  rewardCoins: number;
  rewardXp: number;
  /** Verified activity points (counts toward the monthly reward pool). Never > 0 for plus/milestone quests. */
  rewardPoints: number;
  rewardItem?: Grant;
  /** For seasonal quests. */
  seasonId?: string;
  active: boolean;
}

export interface QuestView {
  instanceKey: string;
  def: QuestDef;
  progress: number;
  target: number;
  status: 'locked' | 'in_progress' | 'claimable' | 'claimed';
  endsAt: string | null;
}

export interface SeasonInfo {
  id: string;
  name: string;
  description: string;
  startsAt: string;
  endsAt: string;
}

export interface ActivityFeedItem {
  id: string;
  at: string;
  kind: string;
  title: string;
  coins: number;
  xp: number;
  points: number;
}

// ---------------------------------------------------------------------------------------------
// Wallet & ledger
// ---------------------------------------------------------------------------------------------
export type WalletKind = 'coins' | 'reward';
export type LedgerStatus = 'posted' | 'pending' | 'failed';

export interface LedgerEntry {
  id: string;
  /** Human-readable transaction reference, e.g. GC-20261215-000123. */
  txRef: string;
  wallet: WalletKind;
  playerId: string;
  /** Signed. Coins = whole coins, reward = centavos. */
  amount: number;
  balanceAfter: number;
  kind: string;
  reason: string;
  status: LedgerStatus;
  /** 'reversed' once a reversing entry exists. The original row is never edited. */
  effectiveStatus: LedgerStatus | 'reversed';
  reversesId: string | null;
  createdAt: string;
  createdBy: string;
  isDemo: boolean;
}

export interface WalletOverview {
  coins: number;
  coinsEarnedToday: number;
  coinsLifetimeEarned: number;
  coinsLifetimeSpent: number;
  reward: { availableCentavos: number; heldCentavos: number; lifetimeAllocatedCentavos: number };
  isDemo: boolean;
}

// ---------------------------------------------------------------------------------------------
// Rewards
// ---------------------------------------------------------------------------------------------
export interface PoolFormula {
  capBps: number;
  minPoints: number;
  maxShareBps: number;
}

/** What players may see about a pool. Funded amount is 0 unless money is actually funded. */
export interface PublicPool {
  period: string;
  status: PoolStatus | 'none';
  /** Cash rewards pool shown to players — exactly 0 when nothing is funded. */
  fundedCentavos: number;
  allocatedCentavos: number;
  eligiblePlayers: number | null;
  periodStart: string;
  periodEnd: string;
  formula: PoolFormula;
  isDemo: boolean;
}

export interface RewardAllocation {
  id: string;
  period: string;
  playerId: string;
  playerName?: string;
  points: number;
  shareBps: number;
  amountCentavos: number;
  capped: boolean;
  ledgerRef: string;
  createdAt: string;
}

export type ClaimStatus = 'submitted' | 'approved' | 'rejected' | 'cancelled' | 'paid';
export type PayoutStatus = 'not_started' | 'awaiting_payout_integration' | 'paid' | 'failed';

export interface RewardClaim {
  id: string;
  playerId: string;
  playerName?: string;
  amountCentavos: number;
  status: ClaimStatus;
  payoutStatus: PayoutStatus;
  submittedAt: string;
  reviewedAt: string | null;
  reviewNote: string | null;
  holdRef: string;
  releaseRef: string | null;
  isDemo: boolean;
}

export interface RewardsOverview {
  currentPeriod: string;
  currentPool: PublicPool;
  pastPools: PublicPool[];
  pointsThisPeriod: number;
  minPoints: number;
  meetsMinPoints: boolean;
  balance: { availableCentavos: number; heldCentavos: number; lifetimeAllocatedCentavos: number };
  allocations: RewardAllocation[];
  claims: RewardClaim[];
  claimRules: {
    minClaimCentavos: number;
    verified: boolean;
    payoutsEnabled: boolean;
  };
  /**
   * Everyone ELSE who currently meets the participation minimum this month (totals only — no names).
   * Together with the funded pool this lets the app show an estimate of the player's share.
   */
  peers: { eligiblePlayers: number; eligiblePoints: number };
}

export interface LeaderboardRow {
  rank: number;
  playerId: string;
  displayName: string;
  avatarAnimalId: string | null;
  title: string;
  level: number;
  points: number;
  isMe: boolean;
  /** Has an active Explorer Plus membership (shown as a violet avatar ring). */
  plus: boolean;
}

// ---------------------------------------------------------------------------------------------
// Players: search, friends, public profiles
// ---------------------------------------------------------------------------------------------
/** What anyone signed in may see about another player. Never includes balances, email or reward data. */
export interface PlayerSummary {
  playerId: string;
  displayName: string;
  avatarAnimalId: string | null;
  title: string;
  level: number;
  plus: boolean;
  animalsOwned: number;
  isFriend: boolean;
  isMe: boolean;
}

export interface PublicProfile extends PlayerSummary {
  memberSince: string;
  featuredAnimalId: string | null;
  /** The animals they own, with their care level. Definitions come from the shared catalogue. */
  collection: { animalId: string; level: number }[];
}

// ---------------------------------------------------------------------------------------------
// Membership
// ---------------------------------------------------------------------------------------------
export interface MembershipInfo {
  active: boolean;
  plan: 'explorer_plus' | null;
  priceCentavos: number;
  renewsAt: string | null;
  cancelAtPeriodEnd: boolean;
  startedAt: string | null;
  isDemo: boolean;
}

// ---------------------------------------------------------------------------------------------
// Dashboard & insights
// ---------------------------------------------------------------------------------------------
export interface Dashboard {
  profile: PlayerProfile;
  level: LevelInfo;
  coins: number;
  reward: {
    availableCentavos: number;
    poolFundedCentavos: number;
    poolStatus: PoolStatus | 'none';
    period: string;
    pointsThisPeriod: number;
    minPoints: number;
    isDemo: boolean;
  };
  animalsOwned: number;
  animalsTotal: number;
  collectionScore: number;
  activity: ActivityStatus;
  quests: QuestView[];
  recent: ActivityFeedItem[];
  featured: CollectionEntry | null;
  leaderboard: LeaderboardRow[];
  season: SeasonInfo | null;
  membership: MembershipInfo;
}

export interface InsightDay {
  day: string;
  points: number;
  coins: number;
  actions: number;
}

export interface Insights {
  days: InsightDay[];
  totals: { points: number; coins: number; actions: number; activeDays: number };
  byKind: { kind: string; count: number }[];
}

// ---------------------------------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------------------------------
export interface AdminOverview {
  players: number;
  activePlayers7d: number;
  coinsInCirculation: number;
  coinTransactions: number;
  rewardPoolOpen: number;
  claimsAwaitingReview: number;
  plusMembers: number;
  currentPeriod: string;
  currentFinance: FinanceSummaryDTO;
  isDemo: boolean;
}

export interface FinanceSummaryDTO {
  period: string;
  grossRevenue: number;
  refunds: number;
  taxes: number;
  processingFees: number;
  directCosts: number;
  operatingExpenses: number;
  pendingRevenue: number;
  eligibleNetRevenue: number;
  maxPool: number;
  recordsCounted: number;
}

export interface AdminPlayerRow extends PlayerProfile {
  email: string | null;
  coins: number;
  rewardAvailableCentavos: number;
  pointsThisPeriod: number;
  animalsOwned: number;
  lastActiveAt: string | null;
  isDemo: boolean;
}

export interface FinanceRecord {
  id: string;
  kind: FinanceKind;
  period: string;
  amountCentavos: number;
  status: FinanceStatus;
  description: string;
  reference: string;
  recordedBy: string;
  createdAt: string;
  isDemo: boolean;
  voidedReason?: string | null;
}

export interface AdminPool {
  period: string;
  /** false → no pool record exists yet; this row is only a preview of the period's revenue and cap. */
  created: boolean;
  status: PoolStatus;
  maxPoolCentavos: number;
  approvedCentavos: number;
  fundedCentavos: number;
  allocatedCentavos: number;
  unallocatedCentavos: number;
  approvedBy: string | null;
  approvedAt: string | null;
  fundedAt: string | null;
  fundingRef: string | null;
  allocatedAt: string | null;
  eligiblePlayers: number | null;
  totalPoints: number | null;
  formula: PoolFormula;
  isDemo: boolean;
  finance: FinanceSummaryDTO;
}

export interface AuditEntry {
  id: string;
  at: string;
  actor: string;
  action: string;
  target: string;
  detail: string;
}

export interface MonthlyReport {
  period: string;
  finance: FinanceSummaryDTO;
  pool: AdminPool | null;
  purchases: { count: number; byType: { type: string; count: number }[] };
  coinsIssued: number;
  coinsSpent: number;
  newPlayers: number;
  activePlayers: number;
  plusMembers: number;
  isDemo: boolean;
}

export interface AdminMembershipRow {
  playerId: string;
  displayName: string;
  active: boolean;
  startedAt: string | null;
  renewsAt: string | null;
  cancelAtPeriodEnd: boolean;
  isDemo: boolean;
}

export interface LedgerQuery {
  wallet?: WalletKind | 'all';
  playerId?: string;
  search?: string;
  limit?: number;
}

// ---------------------------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------------------------
export type ApiErrorCode =
  | 'not_signed_in' | 'forbidden' | 'not_found' | 'validation' | 'conflict'
  | 'not_enough_coins' | 'already_done' | 'level_locked' | 'payments_disabled'
  | 'payouts_disabled' | 'unsupported' | 'suspended' | 'network';

export class ApiError extends Error {
  code: ApiErrorCode;
  constructor(code: ApiErrorCode, message: string) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
  }
}
