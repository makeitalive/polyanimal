import type {
  ActivityResult, ActivityStatus, AdminMembershipRow, AdminOverview, AdminPlayerRow, AdminPool, AnimalDef,
  AuditEntry, BackendInfo, CareType, CollectionEntry, Dashboard, FinanceKind, FinanceRecord, FinanceStatus,
  Insights, Inventory, AnimalDisplay, LeaderboardRow, LedgerEntry, LedgerQuery, MembershipInfo, MonthlyReport,
  PlayerProfile, PlayerSummary, ProductDef, PublicProfile, ProductView, QuestDef, QuestView, RewardAllocation, RewardClaim, RewardsOverview,
  SeasonInfo, Session, WalletKind, WalletOverview,
} from '@/types';

/**
 * Everything the UI can ask the backend to do.
 *
 * TRUST BOUNDARY — every method below is validated by the backend, never by the browser:
 *   • activity rewards, cooldowns and daily caps,
 *   • wallet postings (Game Coins and Reward Balance),
 *   • reward-pool calculation, eligibility and allocation.
 * The demo backend (src/api/demo) simulates that server inside the browser. The Supabase adapter
 * (src/api/supabase) calls Postgres functions / Edge Functions where the same rules are enforced.
 *
 * Every mutation takes an idempotency `key`: sending the same key twice returns the first result
 * and never applies the change twice.
 */
export interface GameApi {
  // Session ---------------------------------------------------------------------------------
  getBackendInfo(): Promise<BackendInfo>;
  getSession(): Promise<Session | null>;
  signInDemo(as: 'player' | 'admin' | 'new'): Promise<Session>;
  signInWithPassword(email: string, password: string): Promise<Session>;
  /** Redirects to Google; on return the Supabase session is picked up by getSession(). Not available in demo mode. */
  signInWithGoogle(): Promise<void>;
  signUp(email: string, password: string, displayName: string): Promise<Session | null>;
  signOut(): Promise<void>;

  // Player ----------------------------------------------------------------------------------
  getDashboard(): Promise<Dashboard>;
  getProfile(): Promise<PlayerProfile>;
  updateProfile(input: { displayName?: string; avatarAnimalId?: string | null; title?: string }): Promise<PlayerProfile>;
  requestVerification(): Promise<PlayerProfile>;
  chooseStarter(animalId: string, key: string): Promise<CollectionEntry>;

  // Collection ------------------------------------------------------------------------------
  listCollection(): Promise<CollectionEntry[]>;
  getAnimal(animalId: string): Promise<CollectionEntry>;
  acquireAnimalWithCoins(animalId: string, key: string): Promise<CollectionEntry>;
  setAnimalDisplay(animalId: string, display: Partial<AnimalDisplay>): Promise<CollectionEntry>;
  setFeaturedAnimal(animalId: string): Promise<void>;
  getInventory(): Promise<Inventory>;

  // Activities & quests ---------------------------------------------------------------------
  getActivityStatus(): Promise<ActivityStatus>;
  dailyCheckIn(key: string): Promise<ActivityResult>;
  careForAnimal(animalId: string, type: CareType, key: string): Promise<ActivityResult>;
  careForAll(key: string): Promise<ActivityResult>;
  explore(destinationId: string, animalId: string, key: string): Promise<ActivityResult>;
  listQuests(): Promise<{ quests: QuestView[]; season: SeasonInfo | null }>;
  claimQuest(instanceKey: string, key: string): Promise<ActivityResult>;

  // Marketplace & membership ----------------------------------------------------------------
  listProducts(): Promise<ProductView[]>;
  purchaseWithCoins(productId: string, key: string): Promise<{ txRef: string; granted: string[] }>;
  /** Demo backend: grants content WITHOUT any payment. Supabase backend: rejects until payments are enabled. */
  purchaseWithPesos(productId: string, key: string): Promise<{ orderId: string; granted: string[]; demo: boolean }>;
  getMembership(): Promise<MembershipInfo>;
  subscribeMembership(key: string): Promise<MembershipInfo>;
  cancelMembership(): Promise<MembershipInfo>;

  // Wallet, rewards, leaderboard --------------------------------------------------------------
  getWallet(): Promise<WalletOverview>;
  listLedger(wallet: WalletKind, limit?: number): Promise<LedgerEntry[]>;
  getRewards(): Promise<RewardsOverview>;
  submitRewardClaim(amountCentavos: number, key: string): Promise<RewardClaim>;
  cancelRewardClaim(claimId: string): Promise<RewardClaim>;
  getLeaderboard(): Promise<LeaderboardRow[]>;
  getInsights(): Promise<Insights>;

  // Other players ---------------------------------------------------------------------------
  /** Search by display name (2+ characters). With no text, lists players to meet. Only public fields are returned. */
  searchPlayers(query: string): Promise<PlayerSummary[]>;
  /** Another player's public page: name, level, Explorer Plus badge and the animals they own. */
  getPublicProfile(playerId: string): Promise<PublicProfile>;
  listFriends(): Promise<PlayerSummary[]>;
  /** One-way and idempotent: adding someone twice is the same as adding them once. */
  addFriend(playerId: string): Promise<void>;
  removeFriend(playerId: string): Promise<void>;

  // Demo-only helpers (throw `unsupported` on a real backend) -------------------------------------
  demoAdvance(to: 'next-day' | 'next-month'): Promise<{ now: string }>;
  demoReset(): Promise<void>;
  demoNow(): Promise<string>;

  // Admin -----------------------------------------------------------------------------------
  adminOverview(): Promise<AdminOverview>;
  adminListPlayers(search?: string): Promise<AdminPlayerRow[]>;
  adminSetPlayerStatus(playerId: string, status: 'active' | 'suspended', reason: string): Promise<void>;
  adminSetPlayerVerified(playerId: string, verified: boolean, reason: string): Promise<void>;
  adminAdjustCoins(playerId: string, amount: number, reason: string, key: string): Promise<LedgerEntry>;

  adminListAnimals(): Promise<AnimalDef[]>;
  adminUpsertAnimal(def: AnimalDef): Promise<AnimalDef>;
  adminListProducts(): Promise<ProductDef[]>;
  adminUpsertProduct(def: ProductDef): Promise<ProductDef>;
  adminListQuestDefs(): Promise<QuestDef[]>;
  adminUpsertQuestDef(def: QuestDef): Promise<QuestDef>;

  adminListLedger(query: LedgerQuery): Promise<LedgerEntry[]>;
  adminReverseEntry(entryId: string, reason: string, key: string): Promise<LedgerEntry>;

  adminListFinance(period?: string): Promise<FinanceRecord[]>;
  adminAddFinanceRecord(input: {
    kind: FinanceKind; period: string; amountCentavos: number; status: FinanceStatus; description: string; reference: string;
  }): Promise<FinanceRecord>;
  adminSettleFinanceRecord(id: string): Promise<FinanceRecord>;
  adminVoidFinanceRecord(id: string, reason: string): Promise<FinanceRecord>;

  adminListPools(): Promise<AdminPool[]>;
  adminProposePool(period: string): Promise<AdminPool>;
  adminApprovePool(period: string, amountCentavos: number): Promise<AdminPool>;
  adminFundPool(period: string, amountCentavos: number, fundingRef: string): Promise<AdminPool>;
  adminRunAllocation(period: string, key: string): Promise<AdminPool>;
  adminClosePool(period: string): Promise<AdminPool>;
  adminCancelPool(period: string, reason: string): Promise<AdminPool>;
  adminListAllocations(period: string): Promise<RewardAllocation[]>;

  adminListClaims(): Promise<RewardClaim[]>;
  adminReviewClaim(claimId: string, decision: 'approve' | 'reject', note: string): Promise<RewardClaim>;

  adminListMemberships(): Promise<AdminMembershipRow[]>;
  adminMonthlyReport(period: string): Promise<MonthlyReport>;
  adminListAudit(): Promise<AuditEntry[]>;
}

export type GameApiMethod = keyof GameApi;
