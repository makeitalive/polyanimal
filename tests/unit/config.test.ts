// Design rules for the content in src/config, so they cannot be broken by editing a config file.
import { describe, expect, test } from 'vitest';
import { ANIMALS, STARTER_ANIMAL_IDS } from '@/config/animals';
import { COSMETICS, DECOR_PACKS } from '@/config/cosmetics';
import { PRODUCTS } from '@/config/products';
import { QUESTS, SEASONS } from '@/config/quests';
import { GAME_COIN_NOTICE, MONTHLY_POOL_NOTICE, PURCHASE_NOTICE, REWARD_AVAILABILITY_NOTICE, REWARD_NOTICE } from '@/config/notices';

describe('quests', () => {
  test('Explorer Plus quests and collection milestones award no reward-pool points', () => {
    for (const q of QUESTS.filter((x) => x.cadence === 'plus' || x.cadence === 'milestone')) expect(q.rewardPoints, q.id).toBe(0);
  });

  test('every quest that awards points is completable with ONE animal (owning more never earns more)', () => {
    const collectionMetrics = ['animals_owned', 'rare_owned'];
    for (const q of QUESTS.filter((x) => x.rewardPoints > 0)) expect(collectionMetrics.includes(q.metric), q.id).toBe(false);
  });

  test('ids are unique and seasonal quests point at a real season', () => {
    expect(new Set(QUESTS.map((q) => q.id)).size).toBe(QUESTS.length);
    for (const q of QUESTS.filter((x) => x.cadence === 'seasonal')) expect(SEASONS.some((s) => s.id === q.seasonId), q.id).toBe(true);
  });
});

describe('catalogue', () => {
  test('animals: unique ids, a starter exists, prices are whole coins', () => {
    expect(new Set(ANIMALS.map((a) => a.id)).size).toBe(ANIMALS.length);
    expect(STARTER_ANIMAL_IDS.length).toBeGreaterThan(0);
    for (const a of ANIMALS) {
      expect(Number.isInteger(a.acquisition.coinPrice), a.id).toBe(true);
      expect(a.acquisition.coinPrice, a.id).toBeGreaterThanOrEqual(0);
    }
  });

  test('marketplace prices stay in the agreed ₱29–₱199 range and products only grant things that exist', () => {
    const animals = new Set(ANIMALS.map((a) => a.id));
    const cosmetics = new Set(COSMETICS.map((c) => c.id));
    const decor = new Set(DECOR_PACKS.map((d) => d.id));
    for (const p of PRODUCTS) {
      if (p.pesoCentavos !== null && p.type !== 'membership') {
        expect(p.pesoCentavos, p.id).toBeGreaterThanOrEqual(2900);
        expect(p.pesoCentavos, p.id).toBeLessThanOrEqual(19900);
      }
      for (const g of p.grants) {
        const known = g.kind === 'animal' ? animals : g.kind === 'cosmetic' ? cosmetics : decor;
        expect(known.has(g.id), `${p.id} grants unknown ${g.kind} ${g.id}`).toBe(true);
      }
    }
  });
});

describe('required notices and wording', () => {
  test('the five required notices carry their key disclosures', () => {
    expect(REWARD_NOTICE).toMatch(/variable and are not guaranteed/);
    expect(GAME_COIN_NOTICE).toMatch(/no cash value and cannot be withdrawn/);
    expect(PURCHASE_NOTICE).toMatch(/does not constitute an investment/);
    expect(MONTHLY_POOL_NOTICE).toMatch(/No fixed daily or monthly income is promised/);
    expect(REWARD_AVAILABILITY_NOTICE).toMatch(/subject to verification/);
  });

  test('no promotional copy promises guaranteed or passive income', () => {
    const banned = /guaranteed (income|returns?|roi|earnings?)|fixed daily (profit|earnings?|income)|passive income|daily profit|get rich|double your money/i;
    const copy = [
      ...ANIMALS.flatMap((a) => [a.description, a.funFact, a.title]),
      ...PRODUCTS.flatMap((p) => [p.name, p.description]),
      ...QUESTS.flatMap((q) => [q.title, q.description]),
    ];
    for (const text of copy) expect(text, text).not.toMatch(banned);
  });
});
