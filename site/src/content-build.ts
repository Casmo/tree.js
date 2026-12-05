// Build-time side of the content pages (loaded by site/vite.config.ts, never shipped to the browser):
// the home page's Style strip and featured Species, the Styles page's sections and the Getting started
// page's first-tree example, prerendered into their placeholders.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { prerenderHome } from './home-content';
import { renderStyleSections } from './styles-guide';

const escape = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** The Getting started page's first-tree snippet: site/src/first-tree.example.ts from its first import (its header comment left out). */
export const FIRST_TREE_SNIPPET = readFileSync(resolve(import.meta.dirname, 'first-tree.example.ts'), 'utf8')
  .replace(/^(\/\/.*\n)+/, '')
  .trimEnd();

/** A content page's placeholders filled in (home: see prerenderHome; `<!-- style-sections -->`, `<!-- first-tree -->`), by its path inside the site; other pages unchanged. */
export function prerenderContent(pagePath: string, html: string): string {
  switch (pagePath.replace(/^\/+/, '')) {
    case 'index.html':
      return prerenderHome(html);
    case 'styles/index.html':
      return html.replace('<!-- style-sections -->', () => renderStyleSections());
    case 'getting-started/index.html':
      return html.replace('<!-- first-tree -->', () => escape(FIRST_TREE_SNIPPET));
    default:
      return html;
  }
}
