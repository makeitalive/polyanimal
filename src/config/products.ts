import type { ProductDef } from '@/types';
import { ANIMALS } from './animals';

// Marketplace catalogue. Every item is OPTIONAL digital content and every item is also reachable
// through normal play with Game Coins. Peso prices are in centavos (₱39 = 3900).
//
// Launch price bands:  basic cosmetic ₱29–49 · special animal ₱79–99 · premium bundle ₱149–199
//                      habitat pack ₱49–99 · starter cosmetic bundle ₱99 · Explorer Plus ₱99/month

const php = (pesos: number) => pesos * 100;

let order = 0;
const p = (def: Omit<ProductDef, 'active' | 'sortOrder'>): ProductDef => ({ ...def, active: true, sortOrder: order++ });

const coinPriceOf = (animalId: string) => ANIMALS.find((a) => a.id === animalId)?.acquisition.coinPrice ?? null;

export const PRODUCTS: ProductDef[] = [
  // Special animals (₱79–99) --------------------------------------------------------------
  p({ id: 'animal-gorilla', type: 'animal', name: 'Gorilla', description: 'Add the Gentle Giant to your collection right away.', pesoCentavos: php(79), coinPrice: coinPriceOf('gorilla'), grants: [{ kind: 'animal', id: 'gorilla' }], badge: 'Rare' }),
  p({ id: 'animal-giant-panda', type: 'animal', name: 'Giant Panda', description: 'Welcome the Bamboo Daydreamer to your zoo.', pesoCentavos: php(89), coinPrice: coinPriceOf('giant-panda'), grants: [{ kind: 'animal', id: 'giant-panda' }], badge: 'Epic' }),
  p({ id: 'animal-elephant', type: 'animal', name: 'Elephant', description: 'The Wise Wanderer, ready for the savanna.', pesoCentavos: php(99), coinPrice: coinPriceOf('elephant'), grants: [{ kind: 'animal', id: 'elephant' }], badge: 'Epic' }),
  p({ id: 'animal-lion', type: 'animal', name: 'Lion', description: 'The King of the Savanna, collected instantly.', pesoCentavos: php(99), coinPrice: coinPriceOf('lion'), grants: [{ kind: 'animal', id: 'lion' }], badge: 'Legendary' }),

  // Premium animal bundles (₱149–199) ----------------------------------------------------
  p({ id: 'bundle-savanna-safari', type: 'bundle', name: 'Savanna Safari Bundle', description: 'Lion, Elephant and Giraffe together, plus the Savanna Gold backdrop.', pesoCentavos: php(199), coinPrice: null, grants: [{ kind: 'animal', id: 'lion' }, { kind: 'animal', id: 'elephant' }, { kind: 'animal', id: 'giraffe' }, { kind: 'cosmetic', id: 'savanna-gold' }], badge: 'Bundle' }),
  p({ id: 'bundle-forest-friends', type: 'bundle', name: 'Forest Friends Bundle', description: 'Giant Panda and Gorilla plus the Jungle Canopy backdrop.', pesoCentavos: php(149), coinPrice: null, grants: [{ kind: 'animal', id: 'giant-panda' }, { kind: 'animal', id: 'gorilla' }, { kind: 'cosmetic', id: 'jungle-canopy' }], badge: 'Bundle' }),
  p({ id: 'bundle-tropical-waters', type: 'bundle', name: 'Tropical Waters Bundle', description: 'Crocodile, Flamingo and Harbor Seal plus the Tropical Oasis habitat pack.', pesoCentavos: php(149), coinPrice: null, grants: [{ kind: 'animal', id: 'crocodile' }, { kind: 'animal', id: 'flamingo' }, { kind: 'animal', id: 'harbor-seal' }, { kind: 'decor', id: 'tropical-oasis' }], badge: 'Bundle' }),

  // Starter cosmetic bundle (₱99) ----------------------------------------------------------
  p({ id: 'bundle-starter-cosmetics', type: 'cosmetic_bundle', name: 'Starter Cosmetic Bundle', description: 'A backdrop, frame, pedestal and sparkle effect to style your first animals.', pesoCentavos: php(99), coinPrice: null, grants: [{ kind: 'cosmetic', id: 'sunset-ridge' }, { kind: 'cosmetic', id: 'mint-ring' }, { kind: 'cosmetic', id: 'mossy' }, { kind: 'cosmetic', id: 'sparkles' }], badge: 'Starter' }),

  // Habitat decoration packs (₱49–99) ------------------------------------------------------
  p({ id: 'decor-savanna-shade', type: 'decor', name: 'Savanna Shade Pack', description: 'Acacia tree, rock pile and dry grass for your animal’s stage.', pesoCentavos: php(49), coinPrice: 450, grants: [{ kind: 'decor', id: 'savanna-shade' }] }),
  p({ id: 'decor-tropical-oasis', type: 'decor', name: 'Tropical Oasis Pack', description: 'Palm tree, bushes and a cool pond.', pesoCentavos: php(59), coinPrice: 550, grants: [{ kind: 'decor', id: 'tropical-oasis' }] }),
  p({ id: 'decor-keepers-corner', type: 'decor', name: "Keeper's Corner Pack", description: 'Hay rack, hay bales, feed bucket and a species sign.', pesoCentavos: php(79), coinPrice: 700, grants: [{ kind: 'decor', id: 'keepers-corner' }] }),
  p({ id: 'decor-play-and-climb', type: 'decor', name: 'Play & Climb Pack', description: 'Climbing logs, scratching post and feeding pole.', pesoCentavos: php(89), coinPrice: 800, grants: [{ kind: 'decor', id: 'play-and-climb' }] }),
  p({ id: 'decor-grand-promenade', type: 'decor', name: 'Grand Promenade Pack', description: 'Lamp posts, a bench and a signpost for a cosy plaza.', pesoCentavos: php(99), coinPrice: 900, grants: [{ kind: 'decor', id: 'grand-promenade' }] }),

  // Basic cosmetics (₱29–49) ---------------------------------------------------------------
  p({ id: 'cos-mint-ring', type: 'cosmetic', name: 'Mint Ring Frame', description: 'A fresh mint-green outline for your animal card.', pesoCentavos: php(29), coinPrice: 250, grants: [{ kind: 'cosmetic', id: 'mint-ring' }] }),
  p({ id: 'cos-mossy', type: 'cosmetic', name: 'Mossy Rock Pedestal', description: 'Moss-covered stone to stand on.', pesoCentavos: php(29), coinPrice: 250, grants: [{ kind: 'cosmetic', id: 'mossy' }] }),
  p({ id: 'cos-log', type: 'cosmetic', name: 'Log Slice Pedestal', description: 'A cosy slice of tree trunk.', pesoCentavos: php(29), coinPrice: 250, grants: [{ kind: 'cosmetic', id: 'log' }] }),
  p({ id: 'cos-sunset-ridge', type: 'cosmetic', name: 'Sunset Ridge Backdrop', description: 'Peach and rose hills at golden hour.', pesoCentavos: php(39), coinPrice: 350, grants: [{ kind: 'cosmetic', id: 'sunset-ridge' }] }),
  p({ id: 'cos-glacier', type: 'cosmetic', name: 'Glacier Bay Backdrop', description: 'Crisp icy blues and white peaks.', pesoCentavos: php(39), coinPrice: 350, grants: [{ kind: 'cosmetic', id: 'glacier' }] }),
  p({ id: 'cos-ice', type: 'cosmetic', name: 'Ice Floe Pedestal', description: 'A chilly block of ice.', pesoCentavos: php(39), coinPrice: 350, grants: [{ kind: 'cosmetic', id: 'ice' }] }),
  p({ id: 'cos-leaves', type: 'cosmetic', name: 'Drifting Leaves Effect', description: 'Soft green leaves on the breeze.', pesoCentavos: php(39), coinPrice: 350, grants: [{ kind: 'cosmetic', id: 'leaves' }] }),
  p({ id: 'cos-petals', type: 'cosmetic', name: 'Blossom Petals Effect', description: 'Pink petals floating by.', pesoCentavos: php(39), coinPrice: 350, grants: [{ kind: 'cosmetic', id: 'petals' }] }),
  p({ id: 'cos-jungle-canopy', type: 'cosmetic', name: 'Jungle Canopy Backdrop', description: 'Deep leafy greens with dappled light.', pesoCentavos: php(49), coinPrice: 450, grants: [{ kind: 'cosmetic', id: 'jungle-canopy' }] }),
  p({ id: 'cos-savanna-gold', type: 'cosmetic', name: 'Savanna Gold Backdrop', description: 'Dry grass, amber dust and a big sky.', pesoCentavos: php(49), coinPrice: 450, grants: [{ kind: 'cosmetic', id: 'savanna-gold' }] }),
  p({ id: 'cos-aurora', type: 'cosmetic', name: 'Aurora Night Backdrop', description: 'Violet sky with shimmering green ribbons.', pesoCentavos: php(49), coinPrice: 500, grants: [{ kind: 'cosmetic', id: 'aurora' }] }),
  p({ id: 'cos-gold-leaf', type: 'cosmetic', name: 'Gold Leaf Frame', description: 'A shiny golden border.', pesoCentavos: php(49), coinPrice: 500, grants: [{ kind: 'cosmetic', id: 'gold-leaf' }] }),
  p({ id: 'cos-crystal', type: 'cosmetic', name: 'Crystal Edge Frame', description: 'Icy faceted edges.', pesoCentavos: php(49), coinPrice: 500, grants: [{ kind: 'cosmetic', id: 'crystal' }] }),
  p({ id: 'cos-sparkles', type: 'cosmetic', name: 'Sparkles Effect', description: 'Twinkling golden sparkles.', pesoCentavos: php(49), coinPrice: 500, grants: [{ kind: 'cosmetic', id: 'sparkles' }] }),
];

export const PRODUCT_BY_ID: Record<string, ProductDef> = Object.fromEntries(PRODUCTS.map((x) => [x.id, x]));

export const EXPLORER_PLUS = {
  id: 'explorer_plus' as const,
  name: 'Explorer Plus',
  pricePerMonthCentavos: php(99),
  periodDays: 30,
  benefits: [
    { title: 'Extra daily quests', body: 'Two additional daily quests that pay Game Coins and XP.' },
    { title: 'Exclusive cosmetics', body: 'The Explorer Badge frame, Twilight backdrop and Fireflies effect while you are a member.' },
    { title: 'More profile style', body: 'Extra profile titles to show off.' },
    { title: 'Detailed gameplay stats', body: 'A 14-day view of your activity, coins and points.' },
    { title: 'Convenience', body: 'A “Care for everyone” button that does your daily care in one tap.' },
    { title: 'Selected seasonal events', body: 'Access to Plus-only seasonal extras when they run.' },
  ],
  fairPlayNote:
    'Explorer Plus quests and conveniences never add reward points. Membership does not change your share of any reward pool.',
};

export const PLUS_PROFILE_TITLES = ['Trail Blazer', 'Habitat Architect', 'Night Owl Keeper'];
export const FREE_PROFILE_TITLES = ['New Keeper', 'Friend of Animals', 'Zoo Explorer', 'Habitat Helper'];
