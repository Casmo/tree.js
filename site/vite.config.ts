// Tree Site build (ADR 0022): a vanilla-TypeScript multi-page app -> site/dist, the root of the
// GitHub Pages artefact. `npm run build:pages` then builds the Tree Editor into site/dist/editor/,
// so one artefact holds both. Relative base: everything works under any Pages path (/tree.js/).
// Every page's `<!-- site-nav -->` placeholder becomes the sticky nav (src/nav.ts), with links
// relative to that page. Textures are copied to dist/textures/ like the Tree Editor's build, for
// the live Viewer and Showcase.
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import { packageAliases, textureDefine } from '../vite.config';
import { renderNav } from './src/nav';

/** The site's pages (HTML files, relative to site/). A new page is added here and gets the nav automatically. */
export const SITE_PAGES = ['index.html', 'trees/index.html', 'styles/index.html', 'getting-started/index.html'];

/** Swaps every page's `<!-- site-nav -->` for the nav markup, with links relative to that page. */
function siteNav(): Plugin {
  return {
    name: 'tree-site-nav',
    transformIndexHtml(html, ctx) {
      return html.replace('<!-- site-nav -->', renderNav(ctx.path));
    },
  };
}

export default defineConfig(({ command }) => ({
  root: import.meta.dirname,
  base: './',
  publicDir: '../assets',
  define: command === 'build' ? { __TREE_TEXTURES_DIR__: JSON.stringify('../textures/') } : textureDefine(command),
  resolve: { alias: packageAliases },
  plugins: [siteNav()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2022',
    sourcemap: true,
    chunkSizeWarningLimit: 1500,
    rollupOptions: {
      input: Object.fromEntries(SITE_PAGES.map((page) => [page.replace(/\/?index\.html$/, '') || 'home', resolve(import.meta.dirname, page)])),
    },
  },
}));
