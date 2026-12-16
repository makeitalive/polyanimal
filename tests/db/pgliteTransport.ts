// A Transport backed by PGlite, so the REAL Supabase adapter (src/api/supabase/gameApi.ts) can be exercised end to end
// against the REAL migrations — with row-level security and function privileges applied exactly as a signed-in browser
// would hit them (role `authenticated`, auth.uid() = the signed-in user).
import { toApiError } from '@/api/supabase/errors';
import type { Row, SelectQuery, Transport } from '@/api/supabase/transport';
import { ApiError } from '@/types';
import type { Db } from './harness';

/** Make results look like PostgREST's JSON: bigint → number, timestamps → ISO strings. */
function norm(v: any): any {
  if (typeof v === 'bigint') return Number(v);
  if (v instanceof Date) return v.toISOString();
  if (Array.isArray(v)) return v.map(norm);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, norm(x)]));
  return v;
}

const ident = (s: string) => {
  if (!/^[a-z_][a-z0-9_]*$/.test(s)) throw new Error(`bad identifier ${s}`);
  return `"${s}"`;
};

export interface PgliteTransport extends Transport {
  /** Pretend the browser holds this user's session (no password check — tests only). */
  signInAs(userId: string | null): void;
  currentUser(): string | null;
}

export function createPgliteTransport(db: Db): PgliteTransport {
  let uid: string | null = null;

  async function inTx<T>(fn: (tx: { query: Db['query'] }) => Promise<T>): Promise<T> {
    try {
      return await db.transaction(async (tx) => {
        await tx.query(`select set_config('test.uid', $1, true)`, [uid ?? '']);
        await tx.exec(`set local role ${uid ? 'authenticated' : 'anon'}`);
        return fn(tx as never);
      });
    } catch (e) {
      throw toApiError(e);
    }
  }

  return {
    signInAs: (id) => { uid = id; },
    currentUser: () => uid,

    async rpc<T>(fn: string, args: Record<string, unknown> = {}) {
      const names = Object.keys(args);
      const params = names.map((n, i) => `${ident(n)} => $${i + 1}`).join(', ');
      const values = names.map((n) => {
        const v = args[n];
        return v !== null && typeof v === 'object' ? JSON.stringify(v) : v;
      });
      return inTx(async (tx) => {
        const res = await tx.query<{ r: T }>(`select public.${ident(fn)}(${params}) as r`, values as unknown[]);
        const r = res.rows[0]?.r;
        return (r === '' ? null : norm(r)) as T;
      });
    },

    async select<T extends Row>(table: string, q: SelectQuery = {}) {
      const params: unknown[] = [];
      const p = (v: unknown) => {
        params.push(v);
        return `$${params.length}`;
      };
      const where: string[] = [];
      for (const [k, v] of Object.entries(q.eq ?? {})) where.push(`${ident(k)} = ${p(v)}`);
      for (const [k, v] of Object.entries(q.neq ?? {})) where.push(`${ident(k)} <> ${p(v)}`);
      for (const [k, v] of Object.entries(q.gte ?? {})) where.push(`${ident(k)} >= ${p(v)}`);
      for (const [k, v] of Object.entries(q.in ?? {})) where.push(`${ident(k)} = any(${p(v)})`);
      const sql =
        `select ${q.columns ?? '*'} from public.${ident(table)}` +
        (where.length ? ` where ${where.join(' and ')}` : '') +
        (q.order ? ` order by ${ident(q.order.column)} ${q.order.ascending === false ? 'desc' : 'asc'}` : '') +
        (q.limit ? ` limit ${Number(q.limit)}` : '');
      return inTx(async (tx) => (await tx.query<T>(sql, params)).rows.map((r) => norm(r) as T));
    },

    auth: {
      async getSession() {
        if (!uid) return null;
        const r = await db.query<{ email: string }>(`select email from auth.users where id = $1`, [uid]);
        return r.rows[0] ? { userId: uid, email: r.rows[0].email } : null;
      },
      async signInWithPassword(email) {
        const r = await db.query<{ id: string }>(`select id from auth.users where lower(email) = lower($1)`, [email]);
        if (!r.rows[0]) throw new ApiError('validation', 'That email or password is not right.');
        uid = r.rows[0].id;
      },
      async signUp(email, _password, displayName) {
        const r = await db.query<{ id: string }>(`insert into auth.users (email, raw_user_meta_data) values ($1, $2::jsonb) returning id`, [email, JSON.stringify({ display_name: displayName })]);
        uid = r.rows[0].id;
        return true;
      },
      async signInWithGoogle() {
        throw new ApiError('unsupported', 'Google sign-in needs a browser.');
      },
      async signOut() {
        uid = null;
      },
    },
  } satisfies PgliteTransport;
}
