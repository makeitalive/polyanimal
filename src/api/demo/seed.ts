// Demo seed data. EVERYTHING here is sample data (flagged isDemo) — fictional players, fictional
// revenue, fictional pools. Nothing is a real financial record.
//
// The demo player's recent history is produced by running the real engine on a rewound clock, and
// the Oct/Nov reward pools go through the real propose → approve → fund → allocate flow, so every
// number you see is internally consistent.

import { addDays, dayKey, dayStartMs, periodBounds, periodKey, prevPeriod } from '@shared/time.ts';
import type { AnimalDef, DestinationDef, FinanceKind } from '@/types';
import { ANIMALS } from '@/config/animals';
import { PRODUCTS } from '@/config/products';
import { QUESTS } from '@/config/quests';
import { DESTINATIONS } from '@/config/game';
import { emptyState, registerSeed, STATE_VERSION, type DemoPlayer, type DemoState } from './state';
import {
  acquireAnimalWithCoins, addEvent, applyDisplay, claimQuest, doCare, doCheckIn, doExplore, grantAnimal, grantItem, postLedger,
  questsFor, setClock,
} from './engine';
import {
  addFinance, approvePool, closePool, fundPool, proposePool, reviewClaim, runAllocation, submitClaim,
} from './rewardsEngine';

const ADMIN = 'u-admin';
const DEMO = 'u-demo';
const php = (n: number) => Math.round(n * 100);

function mk(s: DemoState, o: Partial<DemoPlayer> & { id: string; displayName: string }, createdAt: number): DemoPlayer {
  const p: DemoPlayer = {
    avatarAnimalId: null, title: 'New Keeper', xp: 0, level: 1,
    createdAt: new Date(createdAt).toISOString(), verified: false, status: 'active', featuredAnimalId: null, streak: 0, plus: false,
    email: null, role: 'player', lastActiveAt: null, bot: false, ...o,
  };
  s.players.push(p);
  return p;
}

const BOTS: { name: string; avatar: string; title: string; xp: number; animals: string[]; nov: number; oct: number; dec: number }[] = [
  { name: 'MangoBreeze', avatar: 'lion', title: 'Zoo Explorer', xp: 5200, animals: ['lion', 'elephant', 'giraffe', 'flamingo', 'harbor-seal'], nov: 980, oct: 820, dec: 1300 },
  { name: 'NimbleNico', avatar: 'giant-panda', title: 'Friend of Animals', xp: 4100, animals: ['giant-panda', 'gorilla', 'flamingo'], nov: 760, oct: 700, dec: 1150 },
  { name: 'PepperPaws', avatar: 'elephant', title: 'Habitat Helper', xp: 3300, animals: ['elephant', 'giraffe', 'emperor-penguin'], nov: 640, oct: 560, dec: 1000 },
  { name: 'TinyTala', avatar: 'emperor-penguin', title: 'Zoo Explorer', xp: 2900, animals: ['emperor-penguin', 'harbor-seal', 'crocodile'], nov: 520, oct: 470, dec: 920 },
  { name: 'CloudHopper', avatar: 'giraffe', title: 'Friend of Animals', xp: 2500, animals: ['giraffe', 'flamingo'], nov: 455, oct: 380, dec: 840 },
  { name: 'SariSariSam', avatar: 'gorilla', title: 'New Keeper', xp: 2100, animals: ['gorilla', 'crocodile', 'harbor-seal'], nov: 390, oct: 300, dec: 720 },
  { name: 'KapeKeeper', avatar: 'flamingo', title: 'Habitat Helper', xp: 1700, animals: ['flamingo', 'emperor-penguin'], nov: 310, oct: 260, dec: 620 },
  { name: 'LantadKid', avatar: 'crocodile', title: 'New Keeper', xp: 1500, animals: ['crocodile', 'harbor-seal'], nov: 275, oct: 210, dec: 540 },
  { name: 'UbeLatte', avatar: 'harbor-seal', title: 'Zoo Explorer', xp: 1200, animals: ['harbor-seal', 'flamingo'], nov: 220, oct: 160, dec: 440 },
  { name: 'BukoJuice', avatar: 'emperor-penguin', title: 'New Keeper', xp: 900, animals: ['emperor-penguin'], nov: 180, oct: 120, dec: 350 },
  { name: 'RiverRay', avatar: 'flamingo', title: 'New Keeper', xp: 650, animals: ['flamingo'], nov: 140, oct: 90, dec: 260 },
  { name: 'SkyBayani', avatar: 'harbor-seal', title: 'New Keeper', xp: 400, animals: ['harbor-seal'], nov: 95, oct: 70, dec: 180 },
  { name: 'DalisayD', avatar: 'emperor-penguin', title: 'New Keeper', xp: 220, animals: ['emperor-penguin'], nov: 60, oct: 0, dec: 110 },
  { name: 'MochiMoo', avatar: 'flamingo', title: 'New Keeper', xp: 120, animals: ['flamingo'], nov: 30, oct: 0, dec: 50 },
];

function buildSeed(): DemoState {
  const s = emptyState();
  s.v = STATE_VERSION;
  const real = Date.now();
  const curPeriod = periodKey(real);
  const p1 = prevPeriod(curPeriod);
  const p2 = prevPeriod(p1);
  const todayKey = dayKey(real);
  const at = (daysAgo: number, hour = 10) => dayStartMs(addDays(todayKey, -daysAgo)) + hour * 3_600_000;

  s.animals = structuredClone(ANIMALS) as AnimalDef[];
  s.products = structuredClone(PRODUCTS);
  s.quests = structuredClone(QUESTS);

  // ── players ──────────────────────────────────────────────────────────────────────────────
  mk(s, { id: ADMIN, displayName: 'Demo Admin', role: 'admin', email: 'admin@demo.local', title: 'Zoo Director' }, at(120));
  mk(s, { id: DEMO, displayName: 'Sunny Keeper', email: 'player@demo.local', title: 'Zoo Explorer' }, at(40));
  BOTS.forEach((b, i) => {
    const id = `u-b${String(i + 1).padStart(2, '0')}`;
    const p = mk(s, {
      id, displayName: b.name, avatarAnimalId: b.avatar, featuredAnimalId: b.avatar, title: b.title, xp: b.xp, verified: true, bot: true,
    }, at(60 + i * 3));
    p.level = Math.max(1, Math.floor((1 + Math.sqrt(1 + (4 * b.xp) / 60)) / 2));
  });

  // ── bots: animals, coins, points (summary events only — no per-action noise) ─────────────
  setClock(s, at(35));
  BOTS.forEach((b, i) => {
    const id = `u-b${String(i + 1).padStart(2, '0')}`;
    b.animals.forEach((a) => grantAnimal(s, id, a, 'coins'));
    postLedger(s, { playerId: id, wallet: 'coins', amount: 300 + ((i * 417) % 2100), kind: 'seed_balance', reason: 'Demo starting balance' });
    for (const [period, pts] of [[p2, b.oct], [p1, b.nov]] as const) {
      if (pts > 0) addEvent(s, { playerId: id, kind: 'seed', sub: null, animalId: null, title: 'Sample activity', coins: 0, xp: 0, points: pts, capped: false, at: new Date(periodBounds(period).startMs + 14 * 86_400_000).toISOString() });
    }
    const daysSoFar = Number(todayKey.slice(8, 10));
    const perDay = Math.round(b.dec / Math.max(1, daysSoFar - 1));
    for (let d = daysSoFar - 1; d >= 1 && b.dec > 0; d--) {
      if ((i * 7 + d * 3) % 4 === 0) continue; // a few quiet days
      addEvent(s, { playerId: id, kind: 'seed', sub: null, animalId: null, title: 'Sample activity', coins: 0, xp: 0, points: perDay + ((i + d) % 5), capped: false, at: new Date(at(d)).toISOString() });
    }
  });
  [2, 5, 9].forEach((i) => {
    s.memberships.push({ playerId: `u-b${String(i).padStart(2, '0')}`, active: true, startedAt: new Date(at(12)).toISOString(), renewsAt: new Date(at(-18)).toISOString(), cancelAtPeriodEnd: false });
  });

  // ── the demo player: a real 14-day history produced by the real engine ───────────────────
  setClock(s, at(14));
  postLedger(s, { playerId: DEMO, wallet: 'coins', amount: 100, kind: 'welcome_bonus', reason: 'Welcome gift' });
  grantAnimal(s, DEMO, 'flamingo', 'starter');
  const demo = s.players.find((p) => p.id === DEMO)!;
  demo.avatarAnimalId = 'flamingo';
  demo.featuredAnimalId = 'flamingo';
  grantItem(s, DEMO, { kind: 'cosmetic', id: 'sunset-ridge' }, 'reward');
  grantItem(s, DEMO, { kind: 'cosmetic', id: 'mint-ring' }, 'reward');
  applyDisplay(s, DEMO, 'flamingo', { backdrop: 'sunset-ridge', frame: 'mint-ring' });
  // sample points from earlier months so the Reward Balance has realistic history
  addEvent(s, { playerId: DEMO, kind: 'seed', sub: null, animalId: null, title: 'Sample activity', coins: 0, xp: 0, points: 210, capped: false, at: new Date(periodBounds(p2).startMs + 14 * 86_400_000).toISOString() });
  addEvent(s, { playerId: DEMO, kind: 'seed', sub: null, animalId: null, title: 'Sample activity', coins: 0, xp: 0, points: 340, capped: false, at: new Date(periodBounds(p1).startMs + 14 * 86_400_000).toISOString() });

  const checkinDays = new Set([14, 13, 12, 10, 9, 8, 7, 5, 4, 3, 2, 1]);
  const dest = (i: number): DestinationDef => DESTINATIONS[i % DESTINATIONS.length];
  for (let d = 14; d >= 1; d--) {
    if (!checkinDays.has(d)) continue;
    setClock(s, at(d));
    const attempt = (fn: () => unknown) => {
      try {
        fn();
      } catch {
        /* a step that does not apply on a given day (cap, already done) is simply skipped */
      }
    };
    attempt(() => doCheckIn(s, DEMO));
    attempt(() => doCare(s, DEMO, 'flamingo', 'feed'));
    if (d % 2 === 0) attempt(() => doCare(s, DEMO, 'flamingo', 'play'));
    if (d % 3 === 0) attempt(() => doCare(s, DEMO, 'flamingo', 'groom'));
    const seal = s.owned.some((o) => o.playerId === DEMO && o.animalId === 'harbor-seal');
    if (seal) {
      attempt(() => doCare(s, DEMO, 'harbor-seal', 'feed'));
      if (d % 2 === 1) attempt(() => doCare(s, DEMO, 'harbor-seal', 'play'));
    }
    attempt(() => doExplore(s, DEMO, dest(d).id, seal && d % 2 ? 'harbor-seal' : 'flamingo'));
    if (d % 2 === 0) attempt(() => doExplore(s, DEMO, dest(d + 1).id, 'flamingo'));
    if (d === 9) attempt(() => acquireAnimalWithCoins(s, DEMO, 'harbor-seal'));
    if (d === 4) attempt(() => acquireAnimalWithCoins(s, DEMO, 'giraffe'));
    // claim finished quests as a real player would — but leave the festival quests unclaimed so there is something to try
    for (const q of questsFor(s, DEMO)) if (q.status === 'claimable' && q.def.cadence !== 'seasonal') attempt(() => claimQuest(s, DEMO, q.instanceKey));
  }

  // ── sample finance + reward pools (Oct and Nov through the real flow) ────────────────────
  const fin = (period: string, daysIntoPeriod: number, kind: FinanceKind, pesos: number, description: string, status: 'collected' | 'pending' = 'collected') => {
    setClock(s, Math.min(real, periodBounds(period).startMs + daysIntoPeriod * 86_400_000));
    addFinance(s, ADMIN, { kind, period, amountCentavos: php(pesos), status, description, reference: `DEMO-${period}-${kind.slice(0, 3).toUpperCase()}` });
  };
  const sampleMonth = (period: string, k: number) => {
    fin(period, 7, 'revenue', 4300 * k, 'Sample store sales — week 1');
    fin(period, 14, 'revenue', 5100 * k, 'Sample store sales — week 2');
    fin(period, 21, 'revenue', 4800 * k, 'Sample store sales — week 3');
    fin(period, 27, 'revenue', 4250 * k, 'Sample store sales — week 4 + Explorer Plus');
    fin(period, 20, 'refund', 450 * k, 'Sample refunds');
    fin(period, 26, 'tax', 2100 * k, 'Sample taxes on sales');
    fin(period, 27, 'processing_fee', 920 * k, 'Sample payment processing fees');
    fin(period, 27, 'direct_cost', 3000 * k, 'Sample directly attributable costs (hosting, asset licences)');
    fin(period, 27, 'operating_expense', 4200 * k, 'Sample operating expenses (reported, not deducted from pool base)');
  };
  sampleMonth(p2, 0.78);
  sampleMonth(p1, 1);
  for (const [period, approve, fundAmt, ref] of [[p2, 1500, 1500, 'DEMO-FUND-OCT'], [p1, 2000, 2000, 'DEMO-FUND-NOV']] as const) {
    setClock(s, Math.min(real, periodBounds(period).endMs + 2 * 86_400_000));
    proposePool(s, ADMIN, period);
    approvePool(s, ADMIN, period, php(approve));
    fundPool(s, ADMIN, period, php(fundAmt), ref);
    runAllocation(s, ADMIN, period);
  }
  setClock(s, Math.min(real, periodBounds(p1).endMs + 10 * 86_400_000));
  closePool(s, ADMIN, p2);

  // current month so far: some collected + one pending sale; no pool yet ⇒ players see ₱0.00
  fin(curPeriod, 1, 'revenue', 3100, 'Sample store sales — first days');
  fin(curPeriod, 3, 'revenue', 3280, 'Sample store sales + Explorer Plus');
  fin(curPeriod, 3, 'revenue', 900, 'Sample sales awaiting settlement', 'pending');
  fin(curPeriod, 3, 'tax', 700, 'Sample taxes on sales');
  fin(curPeriod, 3, 'processing_fee', 190, 'Sample payment processing fees');
  fin(curPeriod, 3, 'direct_cost', 800, 'Sample directly attributable costs');

  // sample claims from other (verified) players — shows the admin review queue
  setClock(s, real - 3 * 86_400_000);
  submitClaim(s, 'u-b01', php(100));
  const second = submitClaim(s, 'u-b02', php(60));
  setClock(s, real - 2 * 86_400_000);
  reviewClaim(s, ADMIN, second.id, 'approve', 'Verified identity and activity points.');

  s.clockOffsetMs = 0;
  s.sessionUserId = null;
  return s;
}

registerSeed(buildSeed);

/** Creates a brand-new empty demo player (for trying onboarding). */
export function createNewPlayer(s: DemoState, nowIso: string): DemoPlayer {
  s.counters.player += 1;
  const n = s.counters.player;
  const p: DemoPlayer = {
    id: `u-new-${n}`, displayName: `New Keeper ${n}`, avatarAnimalId: null, title: 'New Keeper', xp: 0, level: 1, createdAt: nowIso,
    verified: false, status: 'active', featuredAnimalId: null, streak: 0, plus: false, email: `new${n}@demo.local`, role: 'player',
    lastActiveAt: null, bot: false,
  };
  s.players.push(p);
  postLedger(s, { playerId: p.id, wallet: 'coins', amount: 100, kind: 'welcome_bonus', reason: 'Welcome gift' });
  return p;
}

export const DEMO_IDS = { admin: ADMIN, player: DEMO } as const;
