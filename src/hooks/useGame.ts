import { useCallback, useRef } from 'react';
import { useMutation, useQuery, useQueryClient, type UseQueryOptions } from '@tanstack/react-query';
import { api } from '@/api';
import type { GameApi, GameApiMethod } from '@/api/types';
import { ApiError } from '@/types';
import { newKey } from '@/lib/id';
import { useToast } from '@/components/ui/Toast';

type Args<M extends GameApiMethod> = Parameters<GameApi[M]>;
type Result<M extends GameApiMethod> = Awaited<ReturnType<GameApi[M]>>;

/** Typed read: `useGameQuery('getDashboard')` or `useGameQuery('getAnimal', ['lion'])`. */
export function useGameQuery<M extends GameApiMethod>(
  method: M,
  args: Args<M> = [] as unknown as Args<M>,
  options?: Omit<UseQueryOptions<Result<M>>, 'queryKey' | 'queryFn'>,
) {
  return useQuery<Result<M>>({
    queryKey: [method, ...args],
    queryFn: () => (api[method] as unknown as (...a: unknown[]) => Promise<Result<M>>)(...args),
    ...options,
  });
}

interface MutationOptions<V, R> {
  success?: string | ((r: R, v: V) => string | null);
  onSuccess?: (r: R, v: V) => void;
  onError?: (e: Error, v: V) => void;
  /** Refresh every query afterwards (default). Game state is interdependent, so this is the safe default. */
  invalidate?: boolean;
}

/**
 * Mutation with a stable idempotency key per user intent: a retry or double-tap re-sends the SAME
 * key, so the server applies the change once. The key is renewed after any definitive answer.
 */
export function useKeyedMutation<V = void, R = unknown>(fn: (vars: V, key: string) => Promise<R>, opts: MutationOptions<V, R> = {}) {
  const qc = useQueryClient();
  const toast = useToast();
  const keyRef = useRef<string | null>(null);

  const m = useMutation<R, Error, V>({
    mutationFn: (vars) => {
      keyRef.current ??= newKey();
      return fn(vars, keyRef.current);
    },
    onSuccess: async (r, v) => {
      keyRef.current = null;
      if (opts.invalidate !== false) await qc.invalidateQueries();
      const msg = typeof opts.success === 'function' ? opts.success(r, v) : opts.success;
      if (msg) toast.success(msg);
      opts.onSuccess?.(r, v);
    },
    onError: (e, v) => {
      if (!(e instanceof ApiError && e.code === 'network')) keyRef.current = null;
      toast.error(e.message || 'Something went wrong.');
      // a refused action usually means the screen was stale (e.g. already done) — refresh it
      if (opts.invalidate !== false) void qc.invalidateQueries();
      opts.onError?.(e, v);
    },
  });
  return m;
}

/** Helper for one-click mutations without arguments. */
export function useAction() {
  const qc = useQueryClient();
  return useCallback(() => qc.invalidateQueries(), [qc]);
}
