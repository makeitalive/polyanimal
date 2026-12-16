/** Client-generated idempotency key: one per user intent, reused on retry. */
export function newKey(prefix = 'k'): string {
  const c = globalThis.crypto;
  const rand = c?.randomUUID ? c.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  return `${prefix}_${rand}`;
}
