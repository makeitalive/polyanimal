import { useMemo, useState } from 'react';
import { Check, Gift, ShoppingBag } from 'lucide-react';
import { cn } from '@/lib/cn';
import { formatPeso } from '@/lib/format';
import { useAuth } from '@/hooks/useAuth';
import { useGameQuery } from '@/hooks/useGame';
import { Coins } from '@/components/game/Money';
import { GrantThumb } from '@/components/game/GrantPreview';
import { PurchaseDialog, type PayMethod } from '@/components/game/PurchaseDialog';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { PageHeader } from '@/components/ui/PageHeader';
import { Notice } from '@/components/ui/Notice';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/States';
import { Chip } from '@/components/ui/Tabs';
import type { ProductType, ProductView } from '@/types';

type Filter = 'all' | ProductType;
const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'Everything' },
  { id: 'animal', label: 'Special animals' },
  { id: 'bundle', label: 'Animal bundles' },
  { id: 'cosmetic', label: 'Cosmetics' },
  { id: 'cosmetic_bundle', label: 'Starter bundle' },
  { id: 'decor', label: 'Habitat packs' },
];
const TYPE_LABEL: Record<ProductType, string> = {
  animal: 'Special animal', bundle: 'Animal bundle', cosmetic: 'Cosmetic', cosmetic_bundle: 'Cosmetic bundle', decor: 'Habitat pack', membership: 'Membership',
};

function ProductCard({ p, onBuy, canPesos }: { p: ProductView; onBuy: (p: ProductView, m: PayMethod) => void; canPesos: boolean }) {
  const shown = p.grants.slice(0, 4);
  const extra = p.grants.length - shown.length;
  return (
    <Card className="flex flex-col overflow-hidden">
      <div className={cn('grid gap-2 bg-gradient-to-br from-leaf-50 to-sun-50 p-4', shown.length === 1 ? 'grid-cols-1' : shown.length === 2 ? 'grid-cols-2' : 'grid-cols-4')}>
        {shown.map((g, i) => (
          <div key={`${g.kind}-${g.id}-${i}`} className={cn('mx-auto w-full', shown.length === 1 ? 'max-w-[9rem]' : shown.length === 2 ? 'max-w-[8rem]' : '')}>
            <GrantThumb grant={g} />
          </div>
        ))}
        {extra > 0 && <p className="col-span-full text-center text-xs font-bold text-ink-mute">+{extra} more</p>}
      </div>
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div>
          <div className="mb-1 flex flex-wrap items-center gap-1.5">
            <Badge tone="gray">{TYPE_LABEL[p.type]}</Badge>
            {p.badge && p.badge !== TYPE_LABEL[p.type] && <Badge tone={p.badge === 'Legendary' ? 'sun' : p.badge === 'Epic' ? 'lilac' : p.badge === 'Rare' ? 'sky' : 'leaf'}>{p.badge}</Badge>}
          </div>
          <h3 className="font-display text-lg font-semibold leading-tight">{p.name}</h3>
          <p className="mt-1 text-sm text-ink-soft">{p.description}</p>
        </div>
        <div className="mt-auto space-y-2">
          {p.fullyOwned ? (
            <p className="flex items-center justify-center gap-2 rounded-2xl bg-leaf-50 py-2.5 font-display font-semibold text-leaf-700"><Check className="h-5 w-5" />You own everything here</p>
          ) : (
            <>
              {p.ownedCount > 0 && <p className="text-xs font-bold text-ink-mute">You already own {p.ownedCount} of {p.totalCount} items.</p>}
              <div className={cn('grid gap-2', p.coinPrice != null && p.pesoCentavos != null ? 'grid-cols-2' : 'grid-cols-1')}>
                {p.coinPrice != null && (
                  <Button variant="sun" onClick={() => onBuy(p, 'coins')} aria-label={`Collect ${p.name} with ${p.coinPrice} Game Coins`}><Coins amount={p.coinPrice} iconClassName="h-4 w-4" /></Button>
                )}
                {p.pesoCentavos != null && (
                  <Button variant="outline" onClick={() => onBuy(p, 'pesos')} disabled={!canPesos} aria-label={`Optional purchase of ${p.name} for ${formatPeso(p.pesoCentavos)}`}>{formatPeso(p.pesoCentavos)}</Button>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </Card>
  );
}

export default function Shop() {
  const q = useGameQuery('listProducts');
  const wallet = useGameQuery('getWallet');
  const { info } = useAuth();
  const [filter, setFilter] = useState<Filter>('all');
  const [buying, setBuying] = useState<{ p: ProductView; m: PayMethod } | null>(null);
  const canPesos = !!(info?.demoCheckout || info?.paymentsEnabled);

  const products = useMemo(() => (q.data ?? []).filter((p) => p.active && p.type !== 'membership' && (filter === 'all' || p.type === filter)), [q.data, filter]);

  return (
    <div className="space-y-5">
      <PageHeader title="Marketplace" eyebrow="Optional digital content"
        subtitle="Everything here is optional digital content that changes how your zoo looks or gets you an animal sooner. You can collect animals and many items just by playing."
        action={wallet.data && <span className="inline-flex items-center gap-2 rounded-full bg-sun-100 px-4 py-2 text-sm font-bold ring-1 ring-sun-300/70">Your Game Coins <Coins amount={wallet.data.coins} iconClassName="h-4 w-4" /></span>} />

      <div className="grid gap-3 md:grid-cols-2"><Notice kind="purchase" /><Notice kind="coins" /></div>
      {info?.demoCheckout && <Notice kind="demo" />}

      <div className="scrollbar-none -mx-1 flex gap-2 overflow-x-auto px-1 pb-1" role="group" aria-label="Filter products">
        {FILTERS.map((f) => <Chip key={f.id} active={filter === f.id} onClick={() => setFilter(f.id)}>{f.label}</Chip>)}
      </div>

      {q.isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-72 rounded-card" />)}</div>
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : products.length === 0 ? (
        <EmptyState icon={<ShoppingBag className="h-7 w-7" />} title="Nothing in this category yet" body="Check back soon — new digital items arrive with seasonal events." />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {products.map((p) => <ProductCard key={p.id} p={p} onBuy={(prod, m) => setBuying({ p: prod, m })} canPesos={canPesos} />)}
        </div>
      )}

      <p className="flex items-start gap-2 text-sm text-ink-mute"><Gift className="mt-0.5 h-4 w-4 shrink-0" />Purchases never add activity points and never change your share of any monthly reward pool. No purchase is ever needed to unlock something you earned.</p>
      <PurchaseDialog product={buying?.p ?? null} method={buying?.m ?? 'coins'} onClose={() => setBuying(null)} />
    </div>
  );
}
