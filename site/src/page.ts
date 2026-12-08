// Runs on every Tree Site page: resolves the remembered Style, makes the internal links carry it,
// wires the nav's mobile menu and exposes the test handle `window.treeSite`.
import type { StyleName } from '@casmo/tree.js';
import { linkWithStyle, rememberedStyle } from './remembered-style';
import './site.css';

export interface TreeSiteHandle {
  status: 'loading' | 'ready';
  /** The page's section: '' (Home), 'plants', 'styles', 'getting-started'. */
  page: string;
  /** The Style this page shows (the remembered Style). */
  style: StyleName;
}

declare global {
  interface Window {
    treeSite?: TreeSiteHandle;
  }
}

/** The browser's localStorage, or null when it is unavailable (private mode, blocked). */
export function browserStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Makes every Tree Site link (`a[data-site-link]`) under `root` carry `?style=<style>`. */
export function linkStyle(root: ParentNode, style: StyleName): void {
  for (const link of root.querySelectorAll<HTMLAnchorElement>('a[data-site-link]')) {
    link.setAttribute('href', linkWithStyle(link.getAttribute('href') ?? './', style));
  }
}

function wireNavToggle(): void {
  const toggle = document.querySelector<HTMLButtonElement>('.nav-toggle');
  const links = document.getElementById('site-nav-links');
  if (!toggle || !links) return;
  const set = (open: boolean) => toggle.setAttribute('aria-expanded', String(open));
  toggle.addEventListener('click', () => set(toggle.getAttribute('aria-expanded') !== 'true'));
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && toggle.getAttribute('aria-expanded') === 'true') {
      set(false);
      toggle.focus();
    }
  });
}

/** Boots a Tree Site page and returns its handle (already `ready`). */
export function startPage(page: string): TreeSiteHandle {
  document.documentElement.classList.add('js');
  const style = rememberedStyle(location.search, browserStorage());
  linkStyle(document, style);
  wireNavToggle();
  window.treeSite = { status: 'ready', page, style };
  return window.treeSite;
}
