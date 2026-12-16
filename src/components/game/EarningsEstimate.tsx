import { useMemo, useState } from 'react';
import { ArrowDown, Banknote, Calculator, CheckCircle2, CircleDashed } from 'lucide-react';
import { cn } from '@/lib/cn';
import { MAX_EXAMPLE_POOL_CENTAVOS, estimateShare, estimateTable, pesosToCentavos } from '@/lib/earnings';
import { formatNumber, formatPeso } from '@/lib/format';
import { Peso } from '@/components/game/Money';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Field, Input } from '@/components/ui/Field';
import type { RewardsOverview } from '@/types';

const pct = (bps: number) => `${(bps / 100).toFixed(2)}%`;
const EXAMPLE_POOL_CENTAVOS = 500_000; // ₱5,000.00 — only used for the "try it" box while no real pool is funded
const POINT_LEVELS = [150, 300, 600, 900, 1200];

function Step({ done, children }: { done?: boolean; children: React.ReactNode }) {
  const Icon = done ? CheckCircle2 : CircleDashed;
  return (
    <li className="flex items-start gap-2.5">
      <Icon className={cn('mt-0.5 h-4 w-4 shrink-0', done ? 'text-leaf-600' : 'text-ink-mute')} aria-hidden="true" />
      <span>{children}</span>
    </li>
  );
}

/**
 * "What would I get?" — the player's share of the funded monthly pool, worked out with the same maths the
 * server uses (estimateShare ⇄ computeAllocations), plus what happens if they then claim it.
 *
 * Only pesos from a FUNDED POOL can ever be shown here. Game Coins are not part of any of this.
 */
export function EarningsEstimate({ r }: { r: RewardsOverview }) {
  const { currentPool: pool, peers, claimRules, balance } = r;
  const opts = { minPoints: pool.formula.minPoints, maxShareBps: pool.formula.maxShareBps };
  const live = useMemo(() => estimateShare(pool.fundedCentavos, r.pointsThisPeriod, peers.eligiblePoints, opts), [pool.fundedCentavos, r.pointsThisPeriod, peers.eligiblePoints, opts.minPoints, opts.maxShareBps]); // eslint-disable-line react-hooks/exhaustive-deps
  const funded = pool.fundedCentavos > 0;
  const players = peers.eligiblePlayers + (live.eligible ? 1 : 0);

  // ── "try it" box ─────────────────────────────────────────────────────────────
  const [poolText, setPoolText] = useState(String((funded ? pool.fundedCentavos : EXAMPLE_POOL_CENTAVOS) / 100));
  const [othersText, setOthersText] = useState(String(peers.eligiblePoints));
  const exPool = pesosToCentavos(poolText);
  const exOthers = /^\d{1,7}$/.test(othersText) ? Number(othersText) : null;
  const poolErr = exPool === null ? 'Enter an amount in pesos, like 5000.' : null;
  const othersErr = exOthers === null ? 'Enter a whole number of points.' : null;
  const levels = useMemo(() => [...new Set([...POINT_LEVELS.map((n) => Math.max(n, pool.formula.minPoints)), ...(r.pointsThisPeriod > 0 ? [r.pointsThisPeriod] : [])])].sort((a, b) => a - b), [r.pointsThisPeriod, pool.formula.minPoints]);
  const rows = useMemo(() => (exPool !== null && exOthers !== null ? estimateTable(exPool, exOthers, levels, opts) : []), [exPool, exOthers, levels, opts.minPoints, opts.maxShareBps]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── wording for the headline figure ──────────────────────────────────────────
  const why = !funded
    ? 'There is no funded pool this month, so nothing is on offer yet. Your Game Coins and collection are unaffected.'
    : !live.eligible
      ? `You need ${pool.formula.minPoints} verified points to take part — you have ${r.pointsThisPeriod}.`
      : `Your ${formatNumber(r.pointsThisPeriod)} of ${formatNumber(live.totalEligiblePoints)} counted points, among ${formatNumber(players)} ${players === 1 ? 'player' : 'players'}. Other players keep earning, so this moves until the month ends.`;

  const belowMinClaim = live.estimatedCentavos > 0 && live.estimatedCentavos + balance.availableCentavos < claimRules.minClaimCentavos;

  return (
    <Card id="estimate" className="scroll-mt-24">
      <CardHeader title="Your estimated reward" icon={<Calculator className="h-5 w-5" />} subtitle="An estimate, worked out the way the server will work it out" />
      <CardBody className="space-y-6">
        {/* headline */}
        <div className="rounded-2xl bg-leaf-50 p-4 sm:p-5">
          <p className="text-xs font-extrabold uppercase tracking-wide text-ink-mute">If this month ended right now</p>
          <Peso centavos={live.estimatedCentavos} className="block font-display text-4xl font-bold" />
          <p className="mt-1.5 text-sm text-ink-soft">{why}</p>
        </div>

        {/* working */}
        <div>
          <h3 className="mb-2 font-display font-semibold">How that number is made</h3>
          <dl className="divide-y divide-ink/8 rounded-2xl ring-1 ring-ink/8 text-sm">
            {[
              ['Funded reward pool', funded ? formatPeso(pool.fundedCentavos) : '₱0.00 (not funded)'],
              ['Your verified points', `${formatNumber(r.pointsThisPeriod)}${live.eligible ? '' : ` (needs ${pool.formula.minPoints})`}`],
              ['Everyone’s counted points', live.eligible || peers.eligiblePoints > 0 ? `${formatNumber(live.totalEligiblePoints)} · ${formatNumber(players)} ${players === 1 ? 'player' : 'players'}` : '—'],
              ['Your share', live.eligible ? `${formatNumber(r.pointsThisPeriod)} ÷ ${formatNumber(live.totalEligiblePoints)} = ${pct(live.shareBps)}${live.capped ? ` — capped at ${pct(pool.formula.maxShareBps)} of the pool` : ''}` : '—'],
            ].map(([k, v]) => (
              <div key={k} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 px-4 py-2.5"><dt className="text-ink-mute">{k}</dt><dd className="font-bold tabular-nums">{v}</dd></div>
            ))}
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 bg-leaf-50/60 px-4 py-3"><dt className="font-bold">Estimated reward</dt><dd><Peso centavos={live.estimatedCentavos} className="text-lg font-bold" /></dd></div>
          </dl>
          <p className="mt-2 text-xs text-ink-mute">Amounts are rounded down to the centavo. Only the server’s calculation at the end of the month counts — this page can’t change what is paid.</p>
        </div>

        {/* withdrawing */}
        <div className="rounded-2xl bg-slate-50 p-4 ring-1 ring-slate-200 sm:p-5">
          <h3 className="mb-1 flex items-center gap-2 font-display font-semibold"><Banknote className="h-4 w-4" aria-hidden="true" />If you withdraw it</h3>
          <p className="text-sm text-ink-soft">
            Reward Balance is already in pesos — there’s nothing to convert. Today it holds <strong className="text-ink">{formatPeso(balance.availableCentavos)}</strong>
            {live.estimatedCentavos > 0 && <>, and the estimate above would be added to it if a pool is shared out for this month</>}.
          </p>
          <ol className="mt-3 space-y-2 text-sm text-ink-soft">
            <Step>The month ends and an admin shares out the <strong>funded</strong> pool. Your share lands in your Reward Balance.</Step>
            <Step done={claimRules.verified}>Your account is <strong>verified</strong>{claimRules.verified ? '.' : ' — ask for this on your Profile.'}</Step>
            <Step done={balance.availableCentavos >= claimRules.minClaimCentavos}>You submit a claim of <strong>{formatPeso(claimRules.minClaimCentavos)} or more</strong>{belowMinClaim ? ' — this estimate alone is below that' : ''}.</Step>
            <Step>An admin reviews the claim.</Step>
            <Step>{claimRules.payoutsEnabled ? 'The approved amount is paid out.' : <>The payout itself — <strong>payout processing isn’t switched on yet</strong>, so nothing is paid out until it is, after the required reviews.</>}</Step>
          </ol>
          <a href="#claim" className="mt-3 inline-flex items-center gap-1.5 text-sm font-bold text-leaf-700 underline"><ArrowDown className="h-4 w-4" aria-hidden="true" />Go to the claim form</a>
        </div>

        {/* try it */}
        <div>
          <h3 className="mb-1 font-display font-semibold">Try the formula</h3>
          <p className="mb-3 text-sm text-ink-soft">See how the same rules treat different point totals. This is a worked example with numbers you choose — <strong>not a forecast</strong>, and not what any pool will be.</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Pool size (₱)" error={poolErr} hint={funded ? 'Starts at this month’s funded pool.' : 'No pool is funded yet, so this starts at an example amount.'}>
              {(id) => <Input id={id} inputMode="decimal" value={poolText} aria-invalid={!!poolErr} onChange={(e) => setPoolText(e.target.value.replace(/[^0-9.,]/g, '').slice(0, 12))} />}
            </Field>
            <Field label="Other players’ counted points" error={othersErr} hint="Starts at the real total for this month.">
              {(id) => <Input id={id} inputMode="numeric" value={othersText} aria-invalid={!!othersErr} onChange={(e) => setOthersText(e.target.value.replace(/\D/g, '').slice(0, 7))} />}
            </Field>
          </div>
          {exPool !== null && exPool >= MAX_EXAMPLE_POOL_CENTAVOS && <p className="mt-2 text-xs text-ink-mute">Examples are limited to {formatPeso(MAX_EXAMPLE_POOL_CENTAVOS)}.</p>}
          {rows.length > 0 && (
            <div className="mt-4 overflow-hidden rounded-2xl ring-1 ring-ink/8">
              <table className="w-full text-sm">
                <caption className="sr-only">Estimated share of the example pool for different point totals</caption>
                <thead className="bg-slate-50 text-left text-xs font-extrabold uppercase tracking-wide text-ink-mute">
                  <tr><th scope="col" className="px-4 py-2.5">Verified points</th><th scope="col" className="px-3 py-2.5 text-right">Share</th><th scope="col" className="px-4 py-2.5 text-right">Estimated reward</th></tr>
                </thead>
                <tbody className="divide-y divide-ink/8">
                  {rows.map(({ points, estimate }) => (
                    <tr key={points} className={cn(points === r.pointsThisPeriod && 'bg-leaf-50')}>
                      <th scope="row" className="px-4 py-2.5 text-left font-bold tabular-nums">{formatNumber(points)}{points === r.pointsThisPeriod && <span className="ml-2 text-xs font-semibold text-leaf-700">you</span>}</th>
                      <td className="px-3 py-2.5 text-right tabular-nums text-ink-soft">{pct(estimate.shareBps)}</td>
                      <td className="px-4 py-2.5 text-right font-display font-bold tabular-nums">{formatPeso(estimate.estimatedCentavos)}{estimate.capped && <span className="ml-1 text-xs font-semibold text-ink-mute" title={`Capped at ${pct(pool.formula.maxShareBps)} of the pool`}>capped</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="mt-2 text-xs text-ink-mute">One player can never receive more than {pct(pool.formula.maxShareBps)} of a pool. Daily activity points are limited for everyone, so points can’t be “farmed”.</p>
        </div>
      </CardBody>
    </Card>
  );
}
