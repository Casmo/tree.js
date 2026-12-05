// The remembered Style: the Style the visitor last chose, kept in browser storage so the whole Tree
// Site stays in that look. Links between Tree Site pages carry it as ?style=; an explicit ?style=
// always wins and becomes the remembered Style. A first-time visitor gets Realistic.
import { STYLE_NAMES, type StyleName } from '@casmo/tree.js';

/** Browser storage key of the remembered Style. */
export const STYLE_STORAGE_KEY = 'tree-site:style';

/** The Style a first-time visitor sees. */
export const DEFAULT_STYLE: StyleName = 'realistic';

/** The part of `localStorage` the remembered Style uses (null when there is no storage at all). */
export type StyleStorage = Pick<Storage, 'getItem' | 'setItem'> | null;

function isStyle(value: string | null): value is StyleName {
  return value !== null && (STYLE_NAMES as string[]).includes(value);
}

/**
 * The Style a page shows, given its query string: a valid `?style=` (then stored), else the stored
 * Style, else Realistic. Storage that is missing or throws (private mode, blocked) is ignored.
 */
export function rememberedStyle(search: string, storage: StyleStorage): StyleName {
  const explicit = new URLSearchParams(search).get('style');
  if (isStyle(explicit)) {
    rememberStyle(explicit, storage);
    return explicit;
  }
  let stored: string | null;
  try {
    stored = storage?.getItem(STYLE_STORAGE_KEY) ?? null;
  } catch {
    stored = null;
  }
  return isStyle(stored) ? stored : DEFAULT_STYLE;
}

/** Makes `style` the remembered Style (a Style the visitor picked). Storage that is missing or throws is ignored. */
export function rememberStyle(style: StyleName, storage: StyleStorage): void {
  try {
    storage?.setItem(STYLE_STORAGE_KEY, style);
  } catch {
    // Not remembered, but this page still shows it.
  }
}

/** `href` (a link to another Tree Site page, usually relative) with `?style=<style>`, other parameters and hash kept. */
export function linkWithStyle(href: string, style: StyleName): string {
  const hashAt = href.indexOf('#');
  const hash = hashAt < 0 ? '' : href.slice(hashAt);
  const beforeHash = hashAt < 0 ? href : href.slice(0, hashAt);
  const queryAt = beforeHash.indexOf('?');
  const path = queryAt < 0 ? beforeHash : beforeHash.slice(0, queryAt);
  const params = new URLSearchParams(queryAt < 0 ? '' : beforeHash.slice(queryAt + 1));
  params.set('style', style);
  return `${path}?${params.toString().replaceAll('%2F', '/')}${hash}`;
}
