/** Where a stored file is served, for people who may see its facility. */
export function assetUrl(id: string): string {
  return `/assets/${encodeURIComponent(id)}`;
}
