// Build-time side of the Species Pages (loaded by site/vite.config.ts, never shipped to the browser):
// one page per Species in the Species data, each the template (site/src/species-page.html) filled
// with that Species' title, names, description, facts, image and snippet in the default Style.
import { styleLabel } from '@casmo/tree.js';
import { SPECIES_BY_NAME, SPECIES_NAMES, type SpeciesName } from '@casmo/tree.js/species';
import { editorLink } from './editor-link';
import { DEFAULT_STYLE } from './remembered-style';
import { SPECIES_PAGE_SEED, speciesFacts, speciesImagePath, speciesSnippet, speciesTitle } from './species-page';
import { VIEWER_DEFAULTS } from './viewer-state';

const escape = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Path (inside the site) of a Species' page. */
export const speciesPagePath = (id: string) => `plants/${id}/index.html`;

/** Every Species Page (paths inside the site), one per Species in the Species data. */
export const SPECIES_PAGES: string[] = SPECIES_NAMES.map(speciesPagePath);

/** The Species whose page lives at `pagePath` (path inside the site, leading slash allowed), or undefined. */
export function speciesOfPage(pagePath: string): SpeciesName | undefined {
  const match = /^\/*plants\/([^/]+)\/index\.html$/.exec(pagePath);
  return SPECIES_NAMES.find((id) => id === match?.[1]);
}

/** The template with the placeholders (`{{title}}`, `{{description}}`, `<!-- species-page -->`) filled for one Species. */
export function prerenderSpeciesPage(template: string, id: SpeciesName): string {
  const species = SPECIES_BY_NAME[id];
  const style = DEFAULT_STYLE;
  const facts = speciesFacts(species)
    .map(({ label, value }) => `<div><dt>${escape(label)}</dt><dd>${escape(value)}</dd></div>`)
    .join('');
  const content = [
    `<p class="species-back"><a href="../" data-site-link><span aria-hidden="true">← </span>All plants</a></p>`,
    '<header class="species-head">',
    '<div class="species-names">',
    `<h1>${escape(species.name)}</h1>`,
    `<p class="species-scientific">${escape(species.scientificName ?? '')}</p>`,
    '</div>',
    // Kept in step with the Viewer by species-page-main.ts (which also wires the E key).
    `<a class="species-editor" href="${escape(editorLink({ ...VIEWER_DEFAULTS, species: id, style }, '../../'))}" aria-keyshortcuts="E">Open in Editor <kbd aria-hidden="true">E</kbd></a>`,
    '</header>',
    '<div class="species-layout">',
    // The Viewer mounts in the stage, its controls under it; until it is ready (or without 3D) the image fills it.
    `<div class="species-viewer" data-habit="${species.habit}" data-fruit="${species.fruit !== undefined}" data-flowers="${species.flowers !== undefined}">`,
    '<div id="species-stage" class="species-stage">',
    `<img class="species-image" src="${speciesImagePath(id, style)}" alt="${escape(`${species.name} in the ${styleLabel(style)} Style`)}" width="400" height="400" decoding="async" />`,
    '</div>',
    '</div>',
    '<div class="species-info">',
    `<p class="species-description">${escape(species.description ?? '')}</p>`,
    `<dl class="species-facts">${facts}</dl>`,
    '<section class="species-snippet" aria-labelledby="species-snippet-heading">',
    '<div class="snippet-head"><h2 id="species-snippet-heading">Grow it in your scene</h2>',
    '<span class="snippet-status" role="status"></span><button class="snippet-copy" type="button">Copy code</button></div>',
    `<pre><code>${escape(speciesSnippet({ species: id, habit: species.habit, style, seed: SPECIES_PAGE_SEED }))}</code></pre>`,
    '</section>',
    '</div>',
    '</div>',
  ].join('\n');
  return template
    .replace('{{title}}', escape(speciesTitle(species)))
    .replace('{{description}}', escape(species.description ?? ''))
    .replace('{{species}}', escape(id))
    .replace('<!-- species-page -->', content);
}
