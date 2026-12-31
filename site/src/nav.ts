// The Tree Site's sticky top nav, as static HTML so every page (including prerendered ones) ships it
// in its markup. Pure: used at build time by the site's Vite config (see site/vite.config.ts), which
// swaps it in for the `<!-- site-nav -->` placeholder of each page.

/** A top-level section of the site, by its first path segment ('' is Home). */
export type NavSection = '' | 'plants' | 'styles' | 'getting-started' | 'editor';

export const GITHUB_URL = 'https://github.com/Casmo/tree.js';
/** The Tree Site of the stable 1.x: the deploy workflow puts it next to this one (.github/workflows/pages.yml, after each release), so it only exists online. */
export const V1_URL = 'https://casmo.github.io/tree.js/v1/';
export const NPM_URL = 'https://www.npmjs.com/package/@casmo/tree.js';

/** Internal entries: path from the site root. Tree Site pages carry the remembered Style (`data-site-link`); the Tree Editor does not read it. */
const INTERNAL: { label: string; section: NavSection; site: boolean }[] = [
  { label: 'Home', section: '', site: true },
  { label: 'Plants', section: 'plants', site: true },
  { label: 'Styles', section: 'styles', site: true },
  { label: 'Getting started', section: 'getting-started', site: true },
  { label: 'Editor', section: 'editor', site: false },
];

/** The relative path from a page (its path inside the site, e.g. 'plants/oak/index.html') back to the site root: './', '../', … */
export function rootOf(pagePath: string): string {
  const depth = pagePath.replace(/^\/+/, '').split('/').length - 1;
  return depth === 0 ? './' : '../'.repeat(depth);
}

/** The section a page belongs to, by its path inside the site. */
export function sectionOf(pagePath: string): NavSection {
  const first = pagePath.replace(/^\/+/, '').split('/')[0] ?? '';
  return INTERNAL.find((entry) => entry.section !== '' && entry.section === first)?.section ?? '';
}

/** Nav markup (skip link + sticky header) for the page at `pagePath` (path inside the site, e.g. 'plants/index.html'). */
export function renderNav(pagePath: string): string {
  const root = rootOf(pagePath);
  const current = sectionOf(pagePath);
  const href = (section: NavSection) => (section === '' ? root : `${root}${section}/`);
  const items = INTERNAL.map(({ label, section, site }) => {
    const attrs = [`href="${href(section)}"`, site ? 'data-site-link' : '', section === current ? 'aria-current="page"' : '']
      .filter(Boolean)
      .join(' ');
    return `<li><a ${attrs}>${label}</a></li>`;
  });
  items.push(`<li><a href="${GITHUB_URL}" rel="noopener">GitHub</a></li>`, `<li><a href="${NPM_URL}" rel="noopener">npm</a></li>`, `<li><a href="${V1_URL}">1.x</a></li>`);
  return [
    '<a class="skip-link" href="#main">Skip to content</a>',
    '<header class="site-header">',
    '<nav class="site-nav" aria-label="Main">',
    `<a class="brand" href="${root}" data-site-link>tree.js</a>`,
    '<button class="nav-toggle" type="button" aria-expanded="false" aria-controls="site-nav-links">Menu</button>',
    `<ul id="site-nav-links" class="nav-links">${items.join('')}</ul>`,
    '</nav>',
    '</header>',
  ].join('\n');
}
