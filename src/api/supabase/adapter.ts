// Supabase wiring: turns a supabase-js client into the small Transport the game adapter uses.
//
// This file is the only place that imports supabase-js. All business rules run inside Postgres
// (supabase/migrations); the browser holds only the public anon key plus the signed-in user's JWT.

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { GameApi } from '../types';
import { createGameApi } from './gameApi';
import { dedupeReads } from './dedupe';
import { toApiError } from './errors';
import type { Row, SelectQuery, Transport } from './transport';

export function createSupabaseTransport(sb: SupabaseClient): Transport {
  return {
    async rpc<T>(fn: string, args?: Record<string, unknown>) {
      const { data, error } = await sb.rpc(fn, args);
      if (error) throw toApiError(error);
      return data as T;
    },
    async select<T extends Row>(table: string, q: SelectQuery = {}) {
      // The supabase-js builder is generic over a generated schema type; we use plain rows here.
      let query: any = sb.from(table).select(q.columns ?? '*');
      for (const [k, v] of Object.entries(q.eq ?? {})) query = query.eq(k, v);
      for (const [k, v] of Object.entries(q.neq ?? {})) query = query.neq(k, v);
      for (const [k, v] of Object.entries(q.gte ?? {})) query = query.gte(k, v);
      for (const [k, v] of Object.entries(q.in ?? {})) query = query.in(k, v as unknown[]);
      if (q.order) query = query.order(q.order.column, { ascending: q.order.ascending ?? true });
      if (q.limit) query = query.limit(q.limit);
      const { data, error } = await query;
      if (error) throw toApiError(error);
      return (data ?? []) as T[];
    },
    auth: {
      async getSession() {
        const { data, error } = await sb.auth.getSession();
        if (error) throw toApiError(error);
        const u = data.session?.user;
        return u ? { userId: u.id, email: u.email ?? null } : null;
      },
      async signInWithPassword(email, password) {
        const { error } = await sb.auth.signInWithPassword({ email, password });
        if (error) throw toApiError(error);
      },
      async signInWithGoogle() {
        // Back to the app root (honours the /polyanimal/ base on GitHub Pages). This exact URL must be in Supabase → Authentication →
        // URL Configuration → Redirect URLs, or Supabase falls back to the Site URL.
        const redirectTo = new URL(import.meta.env.BASE_URL, window.location.origin).toString();
        const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo } });
        if (error) throw toApiError(error);
      },
      async signUp(email, password, displayName) {
        const { data, error } = await sb.auth.signUp({ email, password, options: { data: { display_name: displayName } } });
        if (error) throw toApiError(error);
        return Boolean(data.session);
      },
      async signOut() {
        const { error } = await sb.auth.signOut();
        if (error) throw toApiError(error);
      },
    },
  };
}

const CATALOG_TTL_MS = 10 * 60_000;

export function createSupabaseApi(): GameApi {
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
  if (!url || !anonKey) throw new Error('Supabase is not configured: set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.');
  const sb = createClient(url, anonKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' } });
  // Identical reads in flight together share one request; catalogues (animals, products, quests) change only when an admin edits
  // them, so they are reused for 10 minutes (an admin's own edit clears the cache at once).
  return createGameApi(dedupeReads(createSupabaseTransport(sb)), { catalogTtlMs: CATALOG_TTL_MS });
}
