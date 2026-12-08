// The Catalogue (/trees/): which Species cards show for a set of filters, grouped by Form, and the
// thumbnail and link of each card in the chosen Style. Pure: used at build time to prerender the
// cards (site/vite.config.ts) and in the browser to filter them (trees-page.ts).
import { LEAF_TYPES, STYLE_NAMES, type LeafType, type StyleName, type TreeForm } from '@casmo/tree.js';
import type { SpeciesName, TreeSpeciesDefinition } from '@casmo/tree.js/species';
import { editorLink } from './editor-link';
import { linkWithStyle } from './remembered-style';
import { VIEWER_DEFAULTS } from './viewer-state';

/** What the Catalogue needs to know about a Species. */
export interface CatalogueSpecies {
  id: SpeciesName;
  name: string;
  scientificName: string;
  form: TreeForm;
  leafType: LeafType;
  /** Whether the Species bears Fruit. */
  fruit: boolean;
}

/** The Catalogue's filters. Empty `leafTypes` means every Leaf Type; an empty `query` matches every name. */
export interface CatalogueFilters {
  leafTypes: LeafType[];
  bearsFruit: boolean;
  query: string;
  style: StyleName;
}

/** One card: a Species with its thumbnail, Species Page link and Tree Editor link, all relative to the Catalogue page. */
export interface CatalogueCard extends CatalogueSpecies {
  thumbnail: string;
  href: string;
  /** "Open in Editor": the Species in the chosen Style, with the Viewer's default Seed, Growth and Season. */
  editorHref: string;
}

/** The visible cards of one Form. */
export interface CatalogueGroup {
  form: TreeForm;
  label: string;
  cards: CatalogueCard[];
}

const FORMS: { form: TreeForm; label: string }[] = [
  { form: 'broadleaf', label: 'Broadleaf' },
  { form: 'conifer', label: 'Conifer' },
];

/** The Catalogue's view of a Species definition (`id`: its name in the collection). */
export function catalogueSpecies(id: SpeciesName, species: TreeSpeciesDefinition): CatalogueSpecies {
  return {
    id,
    name: species.name,
    scientificName: species.scientificName ?? '',
    form: species.form,
    leafType: species.foliage.type,
    fruit: species.fruit !== undefined,
  };
}

/** Path of a Species' summer thumbnail in a Style, relative to the Catalogue page (copied there by the site build). */
export function thumbnailPath(id: string, style: StyleName): string {
  return `thumbnails/${id}-${style}.jpg`;
}

/** Whether a Species passes the filters (the Style does not narrow anything). */
export function matches(species: CatalogueSpecies, filters: CatalogueFilters): boolean {
  const query = filters.query.trim().toLowerCase();
  return (
    (filters.leafTypes.length === 0 || filters.leafTypes.includes(species.leafType)) &&
    (!filters.bearsFruit || species.fruit) &&
    (query === '' || species.name.toLowerCase().includes(query) || species.scientificName.toLowerCase().includes(query))
  );
}

/** The visible Species for these filters, grouped by Form (broadleaf, then conifer; empty groups left out), each group sorted by name. */
export function catalogue(list: readonly CatalogueSpecies[], filters: CatalogueFilters): CatalogueGroup[] {
  return FORMS.map(({ form, label }) => ({
    form,
    label,
    cards: list
      .filter((species) => species.form === form && matches(species, filters))
      .sort((a, b) => a.name.localeCompare(b.name, 'en'))
      .map((species) => ({
        ...species,
        thumbnail: thumbnailPath(species.id, filters.style),
        href: linkWithStyle(`${species.id}/`, filters.style),
        editorHref: editorLink({ ...VIEWER_DEFAULTS, species: species.id, style: filters.style }, '../'),
      })),
  })).filter((group) => group.cards.length > 0);
}

/**
 * The filters in a Catalogue URL's query string: `leaf=<type>,<type>`, `fruit=1`, `q=<name>`, `style=<style>`.
 * Unknown values are dropped; without a valid `style` the page's (remembered) Style is used.
 */
export function filtersFromSearch(search: string, style: StyleName): CatalogueFilters {
  const params = new URLSearchParams(search);
  const leaf = new Set((params.get('leaf') ?? '').split(','));
  const explicit = params.get('style');
  return {
    leafTypes: LEAF_TYPES.filter((type) => leaf.has(type)),
    bearsFruit: params.get('fruit') === '1',
    query: params.get('q') ?? '',
    style: STYLE_NAMES.find((name) => name === explicit) ?? style,
  };
}

/** The query string (with `?`) for these filters: only the ones that narrow, plus the Style, Leaf Types in their usual order. */
export function filtersToSearch(filters: CatalogueFilters): string {
  const params = new URLSearchParams();
  const leafTypes = LEAF_TYPES.filter((type) => filters.leafTypes.includes(type));
  if (leafTypes.length > 0) params.set('leaf', leafTypes.join(','));
  if (filters.bearsFruit) params.set('fruit', '1');
  if (filters.query.trim() !== '') params.set('q', filters.query.trim());
  params.set('style', filters.style);
  return `?${params.toString().replaceAll('%2C', ',')}`;
}
