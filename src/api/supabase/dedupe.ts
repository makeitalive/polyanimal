import type { Row, SelectQuery, Transport } from './transport';

// One screen often asks for the same thing from several places at once (the header, the page, a card): getProfile and
// getWallet are good examples. This wrapper shares ONE network request between identical READS that are in flight at the
// same moment, and forgets it as soon as it settles — so there is no staleness window and nothing to invalidate after a
// write. Writes are never shared: every rpc that changes state keeps its own call and its own idempotency key.

/** Database functions that only read. Everything else is treated as a write and passed straight through. */
const READ_RPC = /^rpc_(get_|list_|search_|activity_status$|admin_list_|admin_overview$|admin_monthly_report$)/;
export const isReadRpc = (fn: string) => READ_RPC.test(fn);

export function dedupeReads(inner: Transport): Transport {
  const pending = new Map<string, Promise<unknown>>();

  function shared<T>(key: string, load: () => Promise<T>): Promise<T> {
    const hit = pending.get(key);
    if (hit) return hit as Promise<T>;
    const p = load().finally(() => {
      if (pending.get(key) === p) pending.delete(key);
    });
    pending.set(key, p);
    return p;
  }

  return {
    ...inner,
    rpc<T = unknown>(fn: string, args?: Record<string, unknown>): Promise<T> {
      if (!isReadRpc(fn)) return inner.rpc<T>(fn, args);
      return shared(`rpc:${fn}:${JSON.stringify(args ?? null)}`, () => inner.rpc<T>(fn, args));
    },
    select<T extends Row = Row>(table: string, query?: SelectQuery): Promise<T[]> {
      return shared(`select:${table}:${JSON.stringify(query ?? null)}`, () => inner.select<T>(table, query));
    },
  };
}
