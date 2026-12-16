import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, FlaskConical } from 'lucide-react';
import { api } from '@/api';
import { formatPeso } from '@/lib/format';
import { useAuth } from '@/hooks/useAuth';
import { useGameQuery, useKeyedMutation } from '@/hooks/useGame';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Notice } from '@/components/ui/Notice';
import type { ProductView } from '@/types';
import { Coins } from './Money';
import { useFx } from './RewardFx';
import { GrantThumb, useGrantInfo } from './GrantPreview';

export type PayMethod = 'coins' | 'pesos';

/** Confirmation step for every purchase — always optional, always labelled, always with the notices. */
export function PurchaseDialog({ product, method, onClose }: { product: ProductView | null; method: PayMethod; onClose: () => void }) {
  const fx = useFx();
  const { info } = useAuth();
  const wallet = useGameQuery('getWallet', [], { enabled: !!product });
  const grantInfo = useGrantInfo();
  const [done, setDone] = useState<string[] | null>(null);
  useEffect(() => { if (product) setDone(null); }, [product?.id, method]); // eslint-disable-line react-hooks/exhaustive-deps

  const buy = useKeyedMutation(
    async (_: void, key) => {
      if (!product) throw new Error('No product');
      return method === 'coins' ? await api.purchaseWithCoins(product.id, key) : await api.purchaseWithPesos(product.id, key);
    },
    { onSuccess: (r) => { setDone(r.granted); fx.confetti(); } },
  );

  if (!product) return null;
  const coinsLeft = (wallet.data?.coins ?? 0) - (product.coinPrice ?? 0);
  const canAfford = method === 'pesos' || coinsLeft >= 0;
  const pesosBlocked = method === 'pesos' && !info?.demoCheckout && !info?.paymentsEnabled;

  return (
    <Modal open onClose={onClose} locked={buy.isPending} title={done ? 'All done!' : method === 'coins' ? 'Collect with Game Coins' : 'Optional purchase'}
      footer={done ? (
        <Button block onClick={onClose}>Close</Button>
      ) : (
        <>
          <Button variant="ghost" onClick={onClose} disabled={buy.isPending}>Not now</Button>
          <Button variant={method === 'coins' ? 'sun' : 'primary'} loading={buy.isPending} disabled={!canAfford || pesosBlocked} onClick={() => buy.mutate()}>
            {method === 'coins' ? <>Spend <Coins amount={product.coinPrice ?? 0} iconClassName="h-4 w-4" /></> : info?.demoCheckout ? `Demo checkout · ${formatPeso(product.pesoCentavos ?? 0)}` : `Pay ${formatPeso(product.pesoCentavos ?? 0)}`}
          </Button>
        </>
      )}>
      {done ? (
        <div className="space-y-3 text-center">
          <CheckCircle2 className="mx-auto h-14 w-14 animate-pop text-leaf-500" />
          <p className="font-display text-xl font-semibold">{product.name}</p>
          <p className="text-sm text-ink-soft">{done.length ? `Added: ${done.join(', ')}.` : 'Added to your account.'}</p>
          <Link to="/collection" onClick={onClose} className="inline-block text-sm font-bold text-leaf-700 underline">Go to my collection</Link>
        </div>
      ) : (
        <div className="space-y-4">
          <div>
            <h3 className="font-display text-xl font-semibold">{product.name}</h3>
            <p className="text-sm text-ink-soft">{product.description}</p>
          </div>
          <ul className="grid grid-cols-4 gap-2">
            {product.grants.map((g, i) => (
              <li key={`${g.kind}-${g.id}-${i}`} className="text-center">
                <GrantThumb grant={g} />
                <p className="mt-1 text-[0.7rem] font-bold leading-tight text-ink-soft">{grantInfo(g).name}</p>
              </li>
            ))}
          </ul>
          {product.ownedCount > 0 && <p className="rounded-xl bg-sun-50 p-3 text-sm font-semibold text-sun-700">You already own {product.ownedCount} of {product.totalCount} items here; those won’t be added twice.</p>}
          <div className="flex items-center justify-between rounded-2xl bg-leaf-50 p-4">
            <span className="font-bold text-ink-soft">{method === 'coins' ? 'Price (Game Coins)' : 'Price'}</span>
            {method === 'coins' ? <Coins amount={product.coinPrice ?? 0} className="text-xl" /> : <span className="font-display text-xl font-bold">{formatPeso(product.pesoCentavos ?? 0)}</span>}
          </div>
          {method === 'coins' && (
            <p className={canAfford ? 'text-sm text-ink-mute' : 'text-sm font-bold text-red-600'}>
              {canAfford ? <>Balance after: <Coins amount={coinsLeft} className="text-sm" iconClassName="h-3.5 w-3.5" /></> : `You need ${Math.abs(coinsLeft).toLocaleString('en-PH')} more Game Coins.`}
            </p>
          )}
          {method === 'pesos' && info?.demoCheckout && (
            <p className="flex gap-2 rounded-xl bg-amber-50 p-3 text-sm font-semibold text-amber-900 ring-1 ring-amber-300/70"><FlaskConical className="mt-0.5 h-4 w-4 shrink-0" />Demo checkout: no payment is taken and no real order is created.</p>
          )}
          {pesosBlocked && <p className="rounded-xl bg-slate-100 p-3 text-sm font-semibold text-slate-700">Peso checkout isn’t switched on yet. You can still collect this with Game Coins where it’s offered.</p>}
          <Notice kind="purchase" />
          {method === 'coins' && <Notice kind="coins" />}
        </div>
      )}
    </Modal>
  );
}
