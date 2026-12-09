// The Catalogue moved from /trees/ to /plants/ (ADR 0034). Every old /trees/ and /trees/<species>/
// URL stays as a tiny static page that forwards to its /plants/ page, keeping the query (the Style,
// the Viewer's settings, the filters) and the hash, as the home page forwards old editor links (ADR 0022).
// Pure: used at build time by site/vite.config.ts (emitted into the artefact, served by the dev server).
import { STYLE_NAMES } from '@casmo/tree.js';
import { SPECIES_NAMES, speciesNames } from '@casmo/tree.js/species';

/** One redirect page: `file` (path inside the site) forwards to `target` (relative to that page). */
export interface Redirect {
  file: string;
  target: string;
}

/** The old Catalogue and every old Species Page. */
export const TREES_REDIRECTS: Redirect[] = [
  { file: 'trees/index.html', target: '../plants/' },
  ...SPECIES_NAMES.map((id) => ({ file: `trees/${id}/index.html`, target: `../../plants/${id}/` })),
];

/**
 * The old Catalogue thumbnails (`trees/thumbnails/<id>-<style>.jpg`) of the Tree Species, the only ones the /trees/
 * Catalogue had: copies of `thumbnails` (the /plants/ ones, `source` -> `file`), since an image cannot redirect on
 * static hosting.
 */
export function treesThumbnails(thumbnails: readonly { source: string; file: string }[]): { source: string; file: string }[] {
  const trees = speciesNames('tree');
  return thumbnails.flatMap(({ source, file }) => {
    const name = file.replace(/^plants\/thumbnails\//, '');
    const tree = trees.some((id) => STYLE_NAMES.some((style) => name === `${id}-${style}.jpg`));
    return tree ? [{ source, file: `trees/thumbnails/${name}` }] : [];
  });
}

/** A redirect page to `target` (a relative URL of site-made, HTML-safe characters). */
export function redirectPage(target: string): string {
  return [
    '<!doctype html>',
    '<html lang="en">',
    '<head>',
    '<meta charset="utf-8" />',
    '<meta name="robots" content="noindex" />',
    '<title>Moved to Plants - tree.js</title>',
    `<link rel="canonical" href="${target}" />`,
    `<script>location.replace(${JSON.stringify(target)} + location.search + location.hash);</script>`,
    `<noscript><meta http-equiv="refresh" content="0; url=${target}" /></noscript>`,
    '</head>',
    '<body>',
    `<p>This page has moved to <a href="${target}">Plants</a>.</p>`,
    '</body>',
    '</html>',
    '',
  ].join('\n');
}
