/** Resolve a path stored in config (relative to /public) to a URL that respects Vite's base. */
export function assetUrl(path: string): string {
  return `${import.meta.env.BASE_URL}${path.replace(/^\/+/, '')}`;
}
