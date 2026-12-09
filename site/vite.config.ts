// Tree Site build (ADR 0022): a vanilla-TypeScript multi-page app -> site/dist, the root of the
// GitHub Pages artefact. `npm run build:pages` then builds the Tree Editor into site/dist/editor/,
// so one artefact holds both. Relative base: everything works under any Pages path (/tree.js/).
// Every page's `<!-- site-nav -->` placeholder becomes the sticky nav (src/nav.ts), with links
// relative to that page. Textures are copied to dist/textures/ like the Tree Editor's build, for
// the live Viewer and Showcase. The Catalogue (plants/index.html) is prerendered from the Species data
// and its thumbnails (the gallery's summer shots) are copied to plants/thumbnails/. The Styles and Getting
// started pages are prerendered too (src/content-build.ts). Every Species gets a prerendered Species
// Page at plants/<species-id>/index.html, made from src/species-page.html. Every Species' data is published
// at species/<habit>/<id>.json (ADR 0035), the same public URL as in the library's dist/. The old
// trees/ and trees/<species-id>/ URLs are static redirect pages to their plants/ page (src/trees-redirects.ts), and
// the old trees/thumbnails/ images of the Tree Species are copied there too.
import { createReadStream, existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, runnerImport, type Plugin } from 'vite';
import { packageAliases, speciesJson, textureDefine } from '../vite.config';
import { renderNav } from './src/nav';

const repoRoot = resolve(import.meta.dirname, '..');

/**
 * Loads a site module in Node with the library aliased to its sources (like the site itself), for
 * build-time rendering: the config bundle cannot import '@casmo/tree.js' directly.
 */
export async function loadSiteModule<T>(path: string): Promise<T> {
  const { module } = await runnerImport<T>(resolve(import.meta.dirname, path), { configFile: false, root: import.meta.dirname, resolve: { alias: packageAliases } });
  return module;
}

type CatalogueBuild = typeof import('./src/catalogue-build');
type ContentBuild = typeof import('./src/content-build');
type SpeciesPageBuild = typeof import('./src/species-page-build');
type TreesRedirects = typeof import('./src/trees-redirects');

/** The site's pages (HTML files, relative to site/). A new page is added here and gets the nav automatically. */
export const SITE_PAGES = ['index.html', 'plants/index.html', 'styles/index.html', 'getting-started/index.html'];

/** Swaps every page's `<!-- site-nav -->` for the nav markup, with links relative to that page. */
function siteNav(): Plugin {
  return {
    name: 'tree-site-nav',
    transformIndexHtml(html, ctx) {
      return html.replace('<!-- site-nav -->', renderNav(ctx.path));
    },
  };
}

/** Prerenders the content pages: the Styles sections and the Getting started example. */
function content(build: ContentBuild): Plugin {
  return { name: 'tree-site-content', transformIndexHtml: (html, ctx) => build.prerenderContent(ctx.path, html) };
}

/** Prerenders the Catalogue page and serves (dev) or copies (build) the thumbnails of every Species in every Style. */
function catalogue(build: CatalogueBuild, redirects: TreesRedirects): Plugin {
  // The old /trees/thumbnails/ URLs stay as copies: an image cannot redirect on static hosting.
  const plants = build.catalogueThumbnails();
  const thumbnails = [...plants, ...redirects.treesThumbnails(plants)];
  return {
    name: 'tree-site-catalogue',
    transformIndexHtml(html, ctx) {
      return ctx.path.replace(/^\/+/, '') === 'plants/index.html' ? build.prerenderCatalogue(html) : html;
    },
    configureServer(server) {
      const byUrl = new Map(thumbnails.map(({ source, file }) => [`/${file}`, resolve(repoRoot, source)]));
      server.middlewares.use((req, res, next) => {
        const source = byUrl.get((req.url ?? '').split('?')[0]!);
        if (!source || !existsSync(source)) return next();
        res.setHeader('Content-Type', 'image/jpeg');
        createReadStream(source).pipe(res);
      });
    },
    generateBundle() {
      for (const { source, file } of thumbnails) {
        const path = resolve(repoRoot, source);
        if (!existsSync(path)) this.error(`Catalogue thumbnail ${source} is missing: run \`npm run gallery\`.`);
        this.emitFile({ type: 'asset', fileName: file, source: readFileSync(path) });
      }
    },
  };
}

/**
 * The Species Pages: one per Species, no HTML file on disk. Each `plants/<species-id>/index.html` is
 * a virtual page (the template, prerendered for that Species), built like any other page and served
 * by the dev server.
 */
function speciesPages(build: SpeciesPageBuild): Plugin {
  const template = resolve(import.meta.dirname, 'src/species-page.html');
  const pageOf = (id: string) => (id.startsWith(import.meta.dirname) ? build.speciesOfPage(id.slice(import.meta.dirname.length)) : undefined);
  const render = (species: NonNullable<ReturnType<typeof pageOf>>) => build.prerenderSpeciesPage(readFileSync(template, 'utf8'), species);
  return {
    name: 'tree-site-species-pages',
    resolveId(id) {
      return pageOf(id) ? id : undefined;
    },
    load(id) {
      const species = pageOf(id);
      if (!species) return undefined;
      this.addWatchFile(template);
      return render(species);
    },
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = (req.url ?? '').split('?')[0]!;
        const species = build.speciesOfPage(url.endsWith('/') ? `${url}index.html` : url);
        if (!species) return next();
        try {
          const html = await server.transformIndexHtml(url, render(species), req.originalUrl);
          res.setHeader('Content-Type', 'text/html');
          res.end(html);
        } catch (error) {
          next(error);
        }
      });
    },
  };
}

/** The old /trees/ pages: emitted as static redirect pages, and served as such by the dev server. */
function treesRedirects({ TREES_REDIRECTS, redirectPage }: TreesRedirects): Plugin {
  const byUrl = new Map(TREES_REDIRECTS.flatMap(({ file, target }) => [`/${file}`, `/${file.replace(/index\.html$/, '')}`].map((url) => [url, target])));
  return {
    name: 'tree-site-trees-redirects',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const target = byUrl.get((req.url ?? '').split('?')[0]!);
        if (!target) return next();
        res.setHeader('Content-Type', 'text/html');
        res.end(redirectPage(target));
      });
    },
    generateBundle() {
      for (const { file, target } of TREES_REDIRECTS) this.emitFile({ type: 'asset', fileName: file, source: redirectPage(target) });
    },
  };
}

const speciesPageBuild = await loadSiteModule<SpeciesPageBuild>('src/species-page-build.ts');

export default defineConfig(async ({ command }) => ({
  root: import.meta.dirname,
  base: './',
  publicDir: '../assets',
  define: command === 'build' ? { __TREE_TEXTURES_DIR__: JSON.stringify('../textures/') } : textureDefine(command),
  resolve: { alias: packageAliases },
  plugins: [
    siteNav(),
    catalogue(await loadSiteModule<CatalogueBuild>('src/catalogue-build.ts'), await loadSiteModule<TreesRedirects>('src/trees-redirects.ts')),
    content(await loadSiteModule<ContentBuild>('src/content-build.ts')),
    speciesPages(speciesPageBuild),
    treesRedirects(await loadSiteModule<TreesRedirects>('src/trees-redirects.ts')),
    speciesJson(),
  ],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2022',
    sourcemap: true,
    chunkSizeWarningLimit: 1500,
    rollupOptions: {
      input: Object.fromEntries([...SITE_PAGES, ...speciesPageBuild.SPECIES_PAGES].map((page) => [page.replace(/\/?index\.html$/, '') || 'home', resolve(import.meta.dirname, page)])),
    },
  },
}));
