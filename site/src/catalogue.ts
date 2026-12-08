// The Catalogue (/plants/): which Species cards show for a set of filters, grouped by Habit (and by
// Form inside Trees, ADR 0034), and the
// thumbnail and link of each card in the chosen Style. Pure: used at build time to prerender the
// cards (site/vite.config.ts) and in the browser to filter them (trees-page.ts).
import { LEAF_TYPES, STYLE_NAMES, type LeafType, type SpeciesDefinition, type StyleName, type TreeForm } from '@casmo/tree.js';
import type { SpeciesName } from '@casmo/tree.js/species';
import { editorLink } from './editor-link';
import { linkWithStyle } from './remembered-style';
import { VIEWER_DEFAULTS } from './viewer-state';

/**
 * The Habits the Catalogue groups by, in display order (ADR 0034). Every library Habit must be one of
 * them (`catalogueSpecies` checks it), so a new Habit gets its group and label here first.
 */
export type CatalogueHabit = 'tree' | 'climber' | 'shrub';

const HABITS: { habit: CatalogueHabit; label: string }[] = [
  { habit: 'tree', label: 'Trees' },
  { habit: 'climber', label: 'Climbers' },
  { habit: 'shrub', label: 'Shrubs' },
];

/** What the Catalogue needs to know about a Species. */
export interface CatalogueSpecies {
  id: SpeciesName;
  name: string;
  scientificName: string;
  habit: CatalogueHabit;
  /** Trees only: the Form subgroup. */
  form?: TreeForm;
  leafType: LeafType;
  /** Whether the Species bears Fruit. */
  fruit: boolean;
}

/** The Catalogue's filters. Empty `habits` / `leafTypes` means every Habit / Leaf Type; an empty `query` matches every name. */
export interface CatalogueFilters {
  habits: CatalogueHabit[];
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

/** The visible cards of one Form, inside Trees. */
export interface CatalogueFormGroup {
  form: TreeForm;
  label: string;
  cards: CatalogueCard[];
}

/** The visible cards of one Habit, in display order; Trees also hold them per Form. */
export interface CatalogueGroup {
  habit: CatalogueHabit;
  label: string;
  cards: CatalogueCard[];
  /** Trees only: the Form subgroups (empty ones left out). */
  forms?: CatalogueFormGroup[];
}

const FORMS: { form: TreeForm; label: string }[] = [
  { form: 'broadleaf', label: 'Broadleaf' },
  { form: 'conifer', label: 'Conifer' },
];

/** The Catalogue's view of a Species definition (`id`: its name in the collection). */
export function catalogueSpecies(id: SpeciesName, species: SpeciesDefinition): CatalogueSpecies {
  const habit: CatalogueHabit = species.habit;
  return {
    id,
    name: species.name,
    scientificName: species.scientificName ?? '',
    habit,
    ...(species.habit === 'tree' ? { form: species.form } : {}),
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
    (filters.habits.length === 0 || filters.habits.includes(species.habit)) &&
    (filters.leafTypes.length === 0 || filters.leafTypes.includes(species.leafType)) &&
    (!filters.bearsFruit || species.fruit) &&
    (query === '' || species.name.toLowerCase().includes(query) || species.scientificName.toLowerCase().includes(query))
  );
}

/** The Habits that have Species in `list`, in display order with their group label (the Habit filter's choices). */
export function catalogueHabits(list: readonly CatalogueSpecies[]): { habit: CatalogueHabit; label: string }[] {
  return HABITS.filter(({ habit }) => list.some((species) => species.habit === habit));
}

/**
 * The visible Species for these filters, grouped by Habit (Trees, Climbers, Shrubs; empty groups left
 * out). Trees are subgrouped by Form (broadleaf, then conifer); each (sub)group is sorted by name.
 */
export function catalogue(list: readonly CatalogueSpecies[], filters: CatalogueFilters): CatalogueGroup[] {
  const cardsOf = (keep: (species: CatalogueSpecies) => boolean): CatalogueCard[] =>
    list
      .filter((species) => keep(species) && matches(species, filters))
      .sort((a, b) => a.name.localeCompare(b.name, 'en'))
      .map((species) => ({
        ...species,
        thumbnail: thumbnailPath(species.id, filters.style),
        href: linkWithStyle(`${species.id}/`, filters.style),
        editorHref: editorLink({ ...VIEWER_DEFAULTS, species: species.id, style: filters.style }, '../'),
      }));
  return HABITS.map(({ habit, label }): CatalogueGroup => {
    if (habit !== 'tree') return { habit, label, cards: cardsOf((species) => species.habit === habit) };
    const forms = FORMS.map(({ form, label }) => ({ form, label, cards: cardsOf((species) => species.habit === 'tree' && species.form === form) })).filter(
      (group) => group.cards.length > 0,
    );
    return { habit, label, cards: forms.flatMap((group) => group.cards), forms };
  }).filter((group) => group.cards.length > 0);
}

/**
 * The filters in a Catalogue URL's query string: `habit=<habit>,<habit>`, `leaf=<type>,<type>`, `fruit=1`, `q=<name>`, `style=<style>`.
 * Unknown values are dropped; without a valid `style` the page's (remembered) Style is used.
 */
export function filtersFromSearch(search: string, style: StyleName): CatalogueFilters {
  const params = new URLSearchParams(search);
  const habit = new Set((params.get('habit') ?? '').split(','));
  const leaf = new Set((params.get('leaf') ?? '').split(','));
  const explicit = params.get('style');
  return {
    habits: HABITS.map(({ habit }) => habit).filter((name) => habit.has(name)),
    leafTypes: LEAF_TYPES.filter((type) => leaf.has(type)),
    bearsFruit: params.get('fruit') === '1',
    query: params.get('q') ?? '',
    style: STYLE_NAMES.find((name) => name === explicit) ?? style,
  };
}

/** The query string (with `?`) for these filters: only the ones that narrow, plus the Style, Habits and Leaf Types in their usual order. */
export function filtersToSearch(filters: CatalogueFilters): string {
  const params = new URLSearchParams();
  const habits = HABITS.map(({ habit }) => habit).filter((habit) => filters.habits.includes(habit));
  if (habits.length > 0) params.set('habit', habits.join(','));
  const leafTypes = LEAF_TYPES.filter((type) => filters.leafTypes.includes(type));
  if (leafTypes.length > 0) params.set('leaf', leafTypes.join(','));
  if (filters.bearsFruit) params.set('fruit', '1');
  if (filters.query.trim() !== '') params.set('q', filters.query.trim());
  params.set('style', filters.style);
  return `?${params.toString().replaceAll('%2C', ',')}`;
}
