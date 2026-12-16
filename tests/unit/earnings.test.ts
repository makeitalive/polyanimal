// The "How coins and rewards work" table is built from config, and must never present Game Coins as money.
import { afterEach, describe, expect, test } from 'vitest';
import { ACTIVITY, DAILY_ACTIVITY_POINT_CAP } from '@/config/game';
import { ANIMALS } from '@/config/animals';
import { DAILY_POINT_CAP, earningRows, spendRows } from '@/lib/earnings';
import { INTRO_SEEN_PREFIX, introSeenKey, resetIntroSeen } from '@/lib/introStorage';

describe('earningRows', () => {
  const rows = Object.fromEntries(earningRows().map((r) => [r.id, r]));

  test('shows what the rules really pay', () => {
    expect(rows.checkin).toMatchObject({ coins: '15–45', xp: String(ACTIVITY.checkin.xp), points: String(ACTIVITY.checkin.points) });
    expect(rows.care).toMatchObject({ coins: String(ACTIVITY.care.coins), xp: String(ACTIVITY.care.xp), points: String(ACTIVITY.care.points) });
    expect(rows.explore.points).toBe(String(ACTIVITY.explore.points));
    expect(DAILY_POINT_CAP).toBe(DAILY_ACTIVITY_POINT_CAP);
  });

  test('covers daily, weekly, seasonal and milestone quests; milestones never pay activity points', () => {
    for (const id of ['quest-daily', 'quest-weekly', 'quest-seasonal', 'quest-milestone']) expect(rows[id], id).toBeDefined();
    expect(rows['quest-milestone'].points).toBe('—');
  });

  test('never turns Game Coins into money', () => {
    const text = JSON.stringify([...earningRows(), ...spendRows()]).toLowerCase();
    for (const banned of ['₱', 'peso', 'php', 'cash', 'withdraw', 'convert', 'exchange', 'payout', 'guarantee', 'passive income', 'roi']) {
      expect(text.includes(banned), banned).toBe(false);
    }
  });
});

describe('spendRows', () => {
  const rows = Object.fromEntries(spendRows().map((r) => [r.id, r]));

  test('animal prices come from the catalogue', () => {
    expect(rows.starter.coins).toBe('Free');
    for (const rarity of ['common', 'uncommon', 'rare', 'epic', 'legendary']) {
      const prices = ANIMALS.filter((a) => a.rarity === rarity).map((a) => a.acquisition.coinPrice);
      const lo = Math.min(...prices), hi = Math.max(...prices);
      expect(rows[`animal-${rarity}`].coins, rarity).toBe(lo === hi ? lo.toLocaleString('en-PH') : `${lo.toLocaleString('en-PH')}–${hi.toLocaleString('en-PH')}`);
    }
  });

  test('cosmetics and habitat decorations are listed with a coin price range', () => {
    expect(rows.cosmetic.coins).toMatch(/^\d{3}–\d{3}$/);
    expect(rows.decor.coins).toMatch(/^\d{3}–\d{3}$/);
  });
});

describe('introStorage', () => {
  const store = new Map<string, string>();
  const fake = {
    get length() { return store.size; },
    key: (i: number) => [...store.keys()][i] ?? null,
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  };
  afterEach(() => { store.clear(); delete (globalThis as { sessionStorage?: unknown }).sessionStorage; });

  test('resetIntroSeen forgets every sign-in’s flag and nothing else', () => {
    (globalThis as { sessionStorage?: unknown }).sessionStorage = fake;
    fake.setItem(introSeenKey('a'), '1');
    fake.setItem(introSeenKey('b'), '1');
    fake.setItem('something-else', 'keep');
    resetIntroSeen();
    expect([...store.keys()]).toEqual(['something-else']);
    expect(INTRO_SEEN_PREFIX.startsWith('paw-')).toBe(true);
  });

  test('is harmless where storage is unavailable', () => {
    expect(() => resetIntroSeen()).not.toThrow();
  });
});
