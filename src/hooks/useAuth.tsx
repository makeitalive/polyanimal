import { createContext, useCallback, useContext, useMemo, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, backendMode } from '@/api';
import type { BackendInfo, Session } from '@/types';
import { resetIntroSeen } from '@/lib/introStorage';

interface AuthValue {
  session: Session | null;
  loading: boolean;
  info: BackendInfo | undefined;
  mode: 'demo' | 'supabase';
  isAdmin: boolean;
  refresh: () => Promise<void>;
  /** Make `session` the signed-in user (or nobody) and forget everything cached for the previous user. */
  setSession: (session: Session | null) => void;
  signOut: () => Promise<void>;
}

const Ctx = createContext<AuthValue | null>(null);

/** Queries that describe the app, not the person using it. Everything else is per-user. */
const APP_WIDE_QUERIES = new Set(['getSession', 'getBackendInfo']);

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const sessionQ = useQuery({ queryKey: ['getSession'], queryFn: () => api.getSession(), staleTime: Infinity, retry: false });
  const infoQ = useQuery({ queryKey: ['getBackendInfo'], queryFn: () => api.getBackendInfo(), staleTime: Infinity });

  const refresh = useCallback(async () => {
    await qc.invalidateQueries();
  }, [qc]);

  // Drop the previous user's data first, then write the session: setQueryData notifies the provider's
  // observer, so the whole tree re-renders (and RequireAuth redirects on sign-out). Calling qc.clear()
  // instead would detach the session observer from the cache and leave the old session on screen.
  const setSession = useCallback((next: Session | null) => {
    resetIntroSeen(); // a new sign-in sees the "how it works" intro again
    qc.removeQueries({ predicate: (q) => !APP_WIDE_QUERIES.has(String(q.queryKey[0])) });
    qc.setQueryData(['getSession'], next);
  }, [qc]);

  const signOut = useCallback(async () => {
    await api.signOut();
    setSession(null);
  }, [setSession]);

  const value = useMemo<AuthValue>(() => ({
    session: sessionQ.data ?? null,
    loading: sessionQ.isLoading,
    info: infoQ.data,
    mode: backendMode,
    isAdmin: sessionQ.data?.role === 'admin',
    refresh,
    setSession,
    signOut,
  }), [sessionQ.data, sessionQ.isLoading, infoQ.data, refresh, setSession, signOut]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth must be used inside <AuthProvider>');
  return v;
}
