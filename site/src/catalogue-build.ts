// Build-time side of the Catalogue (loaded by site/vite.config.ts, never shipped to the browser):
// the Species list from the Species data, the prerendered markup of trees/index.html and the
// thumbnails to copy into the artefact.
import { STYLE_NAMES } from '@casmo/tree.js';
import { SPECIES_BY_NAME, type TreeSpeciesDefinition } from '@casmo/tree.js/species';
import { catalogue, catalogueSpecies, thumbnailPath, type CatalogueSpecies } from './catalogue';
import { renderFilters, renderGroups } from './catalogue-view';
import { DEFAULT_STYLE } from './remembered-style';
import { TREE_SPECIES_NAMES, type TreeSpeciesName } from './species-page';

/** The tree Species with that id (its id says its Habit is Tree). */
export const treeSpecies = (id: TreeSpeciesName): TreeSpeciesDefinition => SPECIES_BY_NAME[id] as TreeSpeciesDefinition;

/** Every Species the site shows, as the Catalogue sees it. */
export const CATALOGUE_SPECIES: CatalogueSpecies[] = TREE_SPECIES_NAMES.map((id) => catalogueSpecies(id, treeSpecies(id)));

/** Id of the inline JSON script holding `CATALOGUE_SPECIES` for the page script. */
export const CATALOGUE_DATA_ID = 'catalogue-species';

/** The Catalogue page's placeholders filled in: every Species in the default Style, the filters and the Species list as JSON. */
export function prerenderCatalogue(html: string): string {
  const data = JSON.stringify(CATALOGUE_SPECIES).replaceAll('<', '\\u003c');
  return html
    .replace('<!-- catalogue-filters -->', renderFilters(DEFAULT_STYLE))
    .replace('<!-- catalogue-cards -->', renderGroups(catalogue(CATALOGUE_SPECIES, { leafTypes: [], bearsFruit: false, query: '', style: DEFAULT_STYLE })))
    .replace('<!-- catalogue-data -->', `<script type="application/json" id="${CATALOGUE_DATA_ID}">${data}</script>`);
}

/**
 * The thumbnails of every Species in every Style: the gallery's summer shots (docs/species/images/,
 * made by `npm run gallery`), as `source` (relative to the repo root) -> `file` (relative to the site root).
 */
export function catalogueThumbnails(): { source: string; file: string }[] {
  return TREE_SPECIES_NAMES.flatMap((id) =>
    STYLE_NAMES.map((style) => ({ source: `docs/species/images/${id}-${style}.jpg`, file: `trees/${thumbnailPath(id, style)}` })),
  );
}
