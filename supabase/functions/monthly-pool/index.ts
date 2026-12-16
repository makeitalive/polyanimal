// Scheduled job: create the DRAFT reward pool for the month that just ended.
//
// What this job does:   creates / refreshes a draft with the maximum pool (≤ 20% of eligible net revenue).
// What it NEVER does:   approve a pool, fund a pool, allocate rewards or post anything to a wallet.
// A human administrator reviews the finance records, approves an amount, records the funding, and only then runs
// the allocation from the admin dashboard — each step is validated and audited inside the database.
//
// Auth: shared secret in the `x-cron-secret` header (verify_jwt is off — see supabase/config.toml). Fails closed.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { constantTimeEqual, crossCheckMaxPool, poolPeriodToDraft } from '../_shared/jobs.ts';
import type { FinanceRecordLike } from '../_shared/rewards.ts';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

Deno.serve(async (req: Request) => {
  if (!constantTimeEqual(Deno.env.get('CRON_SECRET') ?? '', req.headers.get('x-cron-secret') ?? '')) return json({ error: 'forbidden' }, 403);

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const period = poolPeriodToDraft(Date.now());

  const { data: pool, error } = await db.rpc('job_create_draft_pool', { p_period: period });
  if (error) {
    // e.g. the pool was cancelled by an admin: leave it alone, report it.
    return json({ ok: false, period, skipped: true, reason: error.message }, 200);
  }

  // Recompute the cap independently from the raw records and flag any disagreement.
  const { data: rows, error: finErr } = await db
    .from('finance_records')
    .select('kind, period, amount_centavos, status, is_demo')
    .eq('period', period);
  if (finErr) return json({ ok: true, period, status: pool?.status, maxPoolCentavos: pool?.maxPoolCentavos, crossCheck: `unavailable: ${finErr.message}` });
  const records: FinanceRecordLike[] = (rows ?? []).map((r) => ({
    kind: r.kind, period: r.period, amountCentavos: Number(r.amount_centavos), status: r.status, isDemo: r.is_demo,
  }));
  const check = pool?.status === 'draft' ? crossCheckMaxPool(records, period, Number(pool.maxPoolCentavos)) : { ok: true as const };

  return json({
    ok: true, period, status: pool?.status, maxPoolCentavos: pool?.maxPoolCentavos, crossCheck: check.ok ? 'ok' : check.reason,
    note: 'Draft only. An administrator must approve and fund the pool before anything can be allocated.',
  });
});
