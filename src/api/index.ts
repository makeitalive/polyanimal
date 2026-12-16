import type { GameApi } from './types';

// The UI only ever talks to `api`. Which backend sits behind it is decided once, at start-up:
//   • VITE_SUPABASE_URL + VITE_SUPABASE_ANON_KEY present → the Supabase adapter (real backend)
//   • otherwise                                          → the self-contained demo backend
// Adapters are loaded lazily so a production build with Supabase doesn't ship the demo seed data.

const useSupabase = Boolean(import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY);

let loaded: Promise<GameApi> | null = null;
function load(): Promise<GameApi> {
  loaded ??= useSupabase
    ? import('./supabase/adapter').then((m) => m.createSupabaseApi())
    : import('./demo/adapter').then(async (m) => {
        await import('./demo/seed'); // registers the demo seed
        return m.createDemoApi();
      });
  return loaded;
}

export const backendMode: 'demo' | 'supabase' = useSupabase ? 'supabase' : 'demo';

export const api: GameApi = new Proxy({} as GameApi, {
  get(_t, prop: string) {
    return async (...args: unknown[]) => {
      const impl = (await load()) as unknown as Record<string, (...a: unknown[]) => Promise<unknown>>;
      return impl[prop](...args);
    };
  },
});
