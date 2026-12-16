// The only thing the game adapter needs from a backend client. Keeping it this small lets the adapter be tested
// against a real Postgres (PGlite) with row-level security, without a live Supabase project.

export type Row = Record<string, any>;

export interface SelectQuery {
  /** PostgREST-style column list, e.g. 'id, def, active'. Defaults to '*'. */
  columns?: string;
  eq?: Record<string, unknown>;
  neq?: Record<string, unknown>;
  gte?: Record<string, unknown>;
  in?: Record<string, readonly unknown[]>;
  order?: { column: string; ascending?: boolean };
  limit?: number;
}

export interface TransportSession {
  userId: string;
  email: string | null;
}

export interface Transport {
  /** Calls a database function. Throws ApiError (already mapped). */
  rpc<T = unknown>(fn: string, args?: Record<string, unknown>): Promise<T>;
  /** Reads rows the signed-in user may see (row-level security applies). Throws ApiError. */
  select<T extends Row = Row>(table: string, query?: SelectQuery): Promise<T[]>;
  auth: {
    getSession(): Promise<TransportSession | null>;
    signInWithPassword(email: string, password: string): Promise<void>;
    /** Resolves true when a session exists straight away, false when e-mail confirmation is required first. */
    signUp(email: string, password: string, displayName: string): Promise<boolean>;
    /** Sends the browser to Google; the player comes back signed in (or not). Resolves only if the redirect did not happen. */
    signInWithGoogle(): Promise<void>;
    signOut(): Promise<void>;
  };
}
