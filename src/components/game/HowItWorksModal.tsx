import { useId } from 'react';
import { Link } from 'react-router-dom';
import { CalendarCheck, Coins as CoinsIcon, Landmark } from 'lucide-react';
import { useGameQuery } from '@/hooks/useGame';
import { DAILY_POINT_CAP, earningRows, spendRows } from '@/lib/earnings';
import { formatDate, formatPeso } from '@/lib/format';
import { Button, buttonClass } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Notice } from '@/components/ui/Notice';
import { Skeleton } from '@/components/ui/States';
import { CoinIcon } from './Money';

interface Props {
  open: boolean;
  onClose: () => void;
  /** When provided, shows a "don't show this when I sign in" checkbox. */
  dontShow?: { value: boolean; onChange: (v: boolean) => void };
}

const th = 'px-2 py-2 text-left text-[0.68rem] font-extrabold uppercase tracking-wider text-ink-mute';
const td = 'px-2 py-2.5 align-top';

function SectionTitle({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return <h3 className="mb-2 flex items-center gap-2 font-display text-base font-semibold"><span className="grid h-7 w-7 place-items-center rounded-xl bg-leaf-100 text-leaf-700">{icon}</span>{children}</h3>;
}

/**
 * A plain-language table of what playing earns and what Game Coins are for, plus the live state of
 * the monthly reward pool. There is no coin→cash rate here on purpose: Game Coins are not convertible.
 */
export function HowItWorksModal({ open, onClose, dontShow }: Props) {
  const rewards = useGameQuery('getRewards', [], { enabled: open });
  const checkId = useId();
  const earn = earningRows();
  const spend = spendRows();
  const r = rewards.data;
  const pool = r?.currentPool;

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title="How coins and rewards work"
      footer={
        <>
          {dontShow && (
            <label htmlFor={checkId} className="mr-auto flex cursor-pointer items-center gap-2 self-center text-sm font-semibold text-ink-soft">
              <input id={checkId} type="checkbox" className="h-4 w-4 accent-leaf-600" checked={dontShow.value} onChange={(e) => dontShow.onChange(e.target.checked)} />
              Don’t show this when I sign in
            </label>
          )}
          <Link to="/rewards" onClick={onClose} className={buttonClass('soft', 'md')}>See my rewards</Link>
          <Button onClick={onClose}>Got it</Button>
        </>
      }
    >
      <div className="space-y-6">
        <p className="text-ink-soft">Here is everything you can earn by playing, and what it is for. Nothing here is a promise of money — cash rewards are separate and come only from a funded monthly pool.</p>

        <section aria-labelledby="hiw-earn">
          <SectionTitle icon={<CalendarCheck className="h-4 w-4" />}><span id="hiw-earn">What playing earns</span></SectionTitle>
          <div className="-mx-2">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-ink/10">
                  <th className={th}>Activity</th>
                  <th className={th}><span className="sm:hidden">Coins</span><span className="hidden sm:inline">Game Coins</span></th>
                  <th className={th}>XP</th>
                  <th className={th}><span className="sm:hidden">Points</span><span className="hidden sm:inline">Activity points</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink/6">
                {earn.map((row) => (
                  <tr key={row.id}>
                    <td className={td}><p className="font-bold">{row.label}</p><p className="text-xs text-ink-mute">{row.note}</p></td>
                    <td className={`${td} whitespace-nowrap font-display font-semibold tabular-nums`}><span className="inline-flex items-center gap-1"><CoinIcon className="h-4 w-4" />{row.coins}</span></td>
                    <td className={`${td} whitespace-nowrap font-display font-semibold tabular-nums text-lilac-600`}>{row.xp}</td>
                    <td className={`${td} whitespace-nowrap font-display font-semibold tabular-nums text-leaf-700`}>{row.points}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-ink-mute">Check-ins, care and exploring can add up to {DAILY_POINT_CAP} activity points a day. The limit is the same for everyone, however many animals you own.</p>
        </section>

        <section aria-labelledby="hiw-spend">
          <SectionTitle icon={<CoinsIcon className="h-4 w-4" />}><span id="hiw-spend">What Game Coins are for</span></SectionTitle>
          <div className="-mx-2">
            <table className="w-full border-collapse text-sm">
              <thead><tr className="border-b border-ink/10"><th className={th}>Item</th><th className={th}>Cost in Game Coins</th></tr></thead>
              <tbody className="divide-y divide-ink/6">
                {spend.map((row) => (
                  <tr key={row.id}>
                    <td className={td}><p className="font-bold">{row.label}</p><p className="text-xs text-ink-mute">{row.note}</p></td>
                    <td className={`${td} whitespace-nowrap font-display font-semibold tabular-nums`}>{row.coins === 'Free' ? 'Free' : <span className="inline-flex items-center gap-1"><CoinIcon className="h-4 w-4" />{row.coins}</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Notice kind="coins" className="mt-3" />
        </section>

        <section aria-labelledby="hiw-pool">
          <SectionTitle icon={<Landmark className="h-4 w-4" />}><span id="hiw-pool">Monthly cash reward pool</span></SectionTitle>
          {rewards.isLoading ? (
            <Skeleton className="h-28 w-full rounded-2xl" />
          ) : pool ? (
            <dl className="grid gap-2 text-sm sm:grid-cols-3">
              <div className="rounded-2xl bg-leaf-50 p-3.5">
                <dt className="text-xs font-bold text-ink-mute">Funded pool this month</dt>
                <dd className="font-display text-xl font-bold">{formatPeso(pool.fundedCentavos)}</dd>
                <dd className="text-xs text-ink-mute">{pool.fundedCentavos > 0 ? `${formatDate(pool.periodStart)} – ${formatDate(pool.periodEnd)}` : 'No funded pool yet'}</dd>
              </div>
              <div className="rounded-2xl bg-leaf-50 p-3.5">
                <dt className="text-xs font-bold text-ink-mute">Your verified points</dt>
                <dd className="font-display text-xl font-bold tabular-nums">{r!.pointsThisPeriod} <span className="text-sm font-semibold text-ink-mute">/ {r!.minPoints} to take part</span></dd>
                <dd className="text-xs text-ink-mute">{r!.meetsMinPoints ? 'You have reached the minimum.' : `${r!.minPoints - r!.pointsThisPeriod} more to reach it.`}</dd>
              </div>
              <div className="rounded-2xl bg-leaf-50 p-3.5">
                <dt className="text-xs font-bold text-ink-mute">Your share</dt>
                <dd className="font-display text-xl font-bold">Your points ÷ everyone’s</dd>
                <dd className="text-xs text-ink-mute">Capped at {pool.formula.maxShareBps / 100}% of the pool per player.</dd>
              </div>
            </dl>
          ) : (
            <p className="text-sm text-ink-mute">Reward details are unavailable right now.</p>
          )}
          <p className="mt-3 rounded-2xl bg-sun-50 p-3.5 text-sm text-ink-soft ring-1 ring-sun-200">Want the numbers? <Link to="/rewards#estimate" onClick={onClose} className="font-bold text-leaf-700 underline">See your estimated reward</Link> — your points, the pool, your share and what happens if you claim it.</p>
          <p className="mt-2 text-sm text-ink-soft">The pool is at most {pool ? pool.formula.capBps / 100 : 20}% of the month’s eligible net revenue, and is shared only once it has been approved and funded. Buying animals, cosmetics, decorations or Explorer Plus never changes your share.</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <Notice kind="reward" />
            <Notice kind="pool" />
          </div>
        </section>
      </div>
    </Modal>
  );
}
