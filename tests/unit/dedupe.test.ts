import { describe, expect, it } from 'vitest';
import { dedupeReads, isReadRpc } from '@/api/supabase/dedupe';
import { createGameApi } from '@/api/supabase/gameApi';
import type { Row, Transport } from '@/api/supabase/transport';

/** A transport that counts calls and answers after a tick, so overlapping calls really overlap. */
function fake(rows: Record<string, Row[]> = {}) {
  const calls: string[] = [];
  let user: string | null = 'u1';
  const tick = () => new Promise<void>((r) => setTimeout(r, 5));
  const t: Transport = {
    async rpc(fn, args) { calls.push(`rpc:${fn}:${JSON.stringify(args ?? null)}`); await tick(); return { fn } as never; },
    async select(table) { calls.push(`select:${table}`); await tick(); return (rows[table] ?? []) as never; },
    auth: {
      async getSession() { return user ? { userId: user, email: null } : null; },
      async signInWithPassword() {}, async signInWithGoogle() {}, async signUp() { return true; }, async signOut() { user = null; },
    },
  };
  return { t, calls, setUser: (u: string | null) => { user = u; } };
}

describe('dedupeReads', () => {
  it('knows reads from writes', () => {
    for (const fn of ['rpc_get_profile', 'rpc_get_wallet', 'rpc_list_quests', 'rpc_search_players', 'rpc_activity_status', 'rpc_admin_list_players', 'rpc_admin_overview'])
      expect(isReadRpc(fn), fn).toBe(true);
    for (const fn of ['rpc_purchase_with_coins', 'rpc_claim_quest', 'rpc_add_friend', 'rpc_care', 'rpc_admin_fund_pool', 'rpc_submit_claim', 'rpc_set_featured'])
      expect(isReadRpc(fn), fn).toBe(false);
  });

  it('shares one request between identical reads in flight, then forgets it', async () => {
    const { t, calls } = fake();
    const d = dedupeReads(t);
    await Promise.all([d.rpc('rpc_get_profile'), d.rpc('rpc_get_profile'), d.rpc('rpc_get_profile')]);
    expect(calls).toEqual(['rpc:rpc_get_profile:null']);
    await d.rpc('rpc_get_profile'); // settled → a later read is a fresh request (no staleness window)
    expect(calls).toHaveLength(2);
  });

  it('keeps different arguments, and different tables, apart', async () => {
    const { t, calls } = fake();
    const d = dedupeReads(t);
    await Promise.all([d.rpc('rpc_search_players', { p_query: 'ab' }), d.rpc('rpc_search_players', { p_query: 'cd' }), d.select('animals'), d.select('products')]);
    expect(calls).toHaveLength(4);
  });

  it('never shares writes — two taps are two calls (the server dedupes by idempotency key)', async () => {
    const { t, calls } = fake();
    const d = dedupeReads(t);
    await Promise.all([d.rpc('rpc_claim_quest', { p_key: 'k' }), d.rpc('rpc_claim_quest', { p_key: 'k' })]);
    expect(calls).toHaveLength(2);
  });

  it('a failed read is not remembered', async () => {
    let n = 0;
    const { t } = fake();
    const flaky: Transport = { ...t, async rpc() { n++; if (n === 1) throw new Error('boom'); return 'ok' as never; } };
    const d = dedupeReads(flaky);
    await expect(d.rpc('rpc_get_wallet')).rejects.toThrow('boom');
    await expect(d.rpc('rpc_get_wallet')).resolves.toBe('ok');
  });
});

describe('catalogue cache', () => {
  const animal = (id: string): Row => ({ id, active: true, def: { id, name: id } });

  it('is reused for the same user, so a second screen costs no catalogue request', async () => {
    const { t, calls } = fake({ animals: [animal('lion')], products: [], owned_animals: [] });
    const api = createGameApi(dedupeReads(t), { catalogTtlMs: 60_000 });
    await api.listCollection().catch(() => {});
    const first = calls.filter((c) => c === 'select:animals').length;
    await api.listCollection().catch(() => {});
    expect(first).toBe(1);
    expect(calls.filter((c) => c === 'select:animals')).toHaveLength(1);
  });

  it('is dropped when a different user signs in (catalogue visibility depends on who asks)', async () => {
    const f = fake({ animals: [animal('lion')], products: [], owned_animals: [] });
    const api = createGameApi(dedupeReads(f.t), { catalogTtlMs: 60_000 });
    await api.listCollection().catch(() => {});
    f.setUser('u2');
    await api.listCollection().catch(() => {});
    expect(f.calls.filter((c) => c === 'select:animals')).toHaveLength(2);
  });

  it('is dropped on sign-out', async () => {
    const f = fake({ animals: [animal('lion')], products: [], owned_animals: [] });
    const api = createGameApi(dedupeReads(f.t), { catalogTtlMs: 60_000 });
    await api.listCollection().catch(() => {});
    await api.signOut();
    f.setUser('u1');
    await api.listCollection().catch(() => {});
    expect(f.calls.filter((c) => c === 'select:animals')).toHaveLength(2);
  });
});
