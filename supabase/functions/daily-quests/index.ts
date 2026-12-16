// Scheduled job: make sure today's and tomorrow's daily quest picks exist.
// (The database also creates them lazily on first use, so this is an optimisation, not a dependency.)
//
// Auth: called by the scheduler with the shared secret in the `x-cron-secret` header (verify_jwt is off for this
// function — see supabase/config.toml). With no CRON_SECRET configured it refuses every request.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { constantTimeEqual, dailyQuestDays } from '../_shared/jobs.ts';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

Deno.serve(async (req: Request) => {
  if (!constantTimeEqual(Deno.env.get('CRON_SECRET') ?? '', req.headers.get('x-cron-secret') ?? '')) return json({ error: 'forbidden' }, 403);

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const days = dailyQuestDays(Date.now());
  const done: string[] = [];
  for (const day of days) {
    const { error } = await db.rpc('ensure_daily_quests', { p_day: day });
    if (error) return json({ error: error.message, day, done }, 500);
    done.push(day);
  }
  return json({ ok: true, days: done });
});
