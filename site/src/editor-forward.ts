// The Tree Editor used to live at the site root, so old links look like /?start=oak/realistic&seed=3.
// The home page forwards those to editor/ with the same query, so they keep working (ADR 0022).

/** Query parameters the Tree Editor reads; any of them on the home page means "this was an editor link". */
export const EDITOR_PARAMS = ['start', 'seed', 'growth', 'season', 'backend'] as const;

/** The relative URL (from the site root) to forward to, or null when the home page should just show. */
export function editorForward(search: string, hash = ''): string | null {
  const params = new URLSearchParams(search);
  if (!EDITOR_PARAMS.some((name) => params.has(name))) return null;
  return `editor/${search.startsWith('?') ? search : `?${search}`}${hash}`;
}
