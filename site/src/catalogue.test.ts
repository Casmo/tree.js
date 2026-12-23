import { SPECIES_BY_NAME, SPECIES_NAMES, type SpeciesName } from '@casmo/tree.js/species';
import { describe, expect, it } from 'vitest';
import { catalogue, catalogueHabits, catalogueSpecies, filtersFromSearch, filtersToSearch, type CatalogueFilters, type CatalogueGroup, type CatalogueSpecies } from './catalogue';

const ALL = SPECIES_NAMES.map((id) => catalogueSpecies(id, SPECIES_BY_NAME[id]));
const NONE: CatalogueFilters = { habits: [], leafTypes: [], bearsFruit: false, query: '', style: 'realistic' };
const ids = (filters: Partial<CatalogueFilters>) => catalogue(ALL, { ...NONE, ...filters }).flatMap((group) => group.cards.map((card) => card.id));
const forms = (group: CatalogueGroup | undefined) => group?.forms?.map((sub) => [sub.form, sub.label, sub.cards.length]);

// One more Climber as the Catalogue would see it.
const other = (id: string, name: string, habit: CatalogueSpecies['habit']): CatalogueSpecies => ({ id: id as SpeciesName, name, scientificName: '', habit, leafType: 'broad', fruit: false });
const MIXED = [...ALL, other('trumpet', 'Trumpet Vine', 'climber')];

describe('the Catalogue', () => {
  it('shows every Tree under Trees, broadleaves first, then conifers, each Form by name, then the Climbers and the Shrubs', () => {
    const groups = catalogue(ALL, NONE);
    expect(groups.map((group) => [group.habit, group.label, group.cards.length])).toEqual([
      ['tree', 'Trees', 29],
      ['climber', 'Climbers', 6],
      ['shrub', 'Shrubs', 10],
    ]);
    expect(groups[1]!.cards.map((card) => card.name)).toEqual(['Boston Ivy', 'Chinese Wisteria', 'Clematis montana', "Climbing Rose 'New Dawn'", 'Common Ivy', 'Virginia Creeper']);
    expect(groups[2]!.cards.map((card) => card.name)).toEqual(['Boxwood', 'Elderberry', 'Forsythia', 'Hazel', 'Hydrangea', 'Lavender', 'Lilac', 'Red Osier Dogwood', 'Rhododendron', 'Rugosa Rose']);
    expect(forms(groups[0])).toEqual([
      ['broadleaf', 'Broadleaf', 21],
      ['conifer', 'Conifer', 8],
    ]);
    expect(groups[0]!.forms![1]!.cards.map((card) => card.name)).toEqual(['Cedar', 'Douglas Fir', 'Hemlock', 'Juniper', 'Pine', 'Redwood', 'Sequoia', 'Spruce']);
    expect(groups[0]!.cards.slice(0, 3).map((card) => card.name)).toEqual(['Almond', 'Apple', 'Ash']);
    expect(groups[0]!.cards[21]!.name).toBe('Cedar');
  });

  it('groups the Species by Habit: Trees, Climbers, Shrubs, with Form subgroups inside Trees only', () => {
    const groups = catalogue(MIXED, NONE);
    expect(groups.map((group) => [group.habit, group.label, group.cards.length])).toEqual([
      ['tree', 'Trees', 29],
      ['climber', 'Climbers', 7],
      ['shrub', 'Shrubs', 10],
    ]);
    expect(groups[1]!.cards.map((card) => card.name)).toEqual(['Boston Ivy', 'Chinese Wisteria', 'Clematis montana', "Climbing Rose 'New Dawn'", 'Common Ivy', 'Trumpet Vine', 'Virginia Creeper']);
    expect(groups[1]!.forms).toBeUndefined();
    expect(groups[2]!.forms).toBeUndefined();
  });

  it('narrows to the chosen Habits (any of them), leaving the other groups out', () => {
    expect(catalogue(MIXED, { ...NONE, habits: ['shrub', 'climber'] }).map((group) => group.habit)).toEqual(['climber', 'shrub']);
    expect(catalogue(MIXED, { ...NONE, habits: ['tree'] }).map((group) => group.habit)).toEqual(['tree']);
    expect(catalogue(MIXED, { ...NONE, habits: ['climber'], query: 'trumpet' }).flatMap((group) => group.cards.map((card) => card.id))).toEqual(['trumpet']);
  });

  it('lists the Habits that have Species, in Catalogue order', () => {
    expect(catalogueHabits(ALL)).toEqual([
      { habit: 'tree', label: 'Trees' },
      { habit: 'climber', label: 'Climbers' },
      { habit: 'shrub', label: 'Shrubs' },
    ]);
    expect(catalogueHabits(MIXED).map(({ habit }) => habit)).toEqual(['tree', 'climber', 'shrub']);
  });

  it('narrows to the chosen Leaf Types (any of them)', () => {
    expect(ids({ leafTypes: ['needle'] })).toEqual(['douglas-fir', 'hemlock', 'pine', 'redwood', 'spruce', 'lavender']);
    expect(ids({ leafTypes: ['lobed', 'scale'] })).toEqual(['oak', 'red-oak', 'white-oak', 'cedar', 'juniper', 'sequoia', 'boston-ivy', 'common-ivy']);
  });

  it('narrows to the Species that bear Fruit', () => {
    const fruiting = ids({ bearsFruit: true });
    expect(fruiting).toHaveLength(33);
    expect(fruiting).toContain('rugosa-rose');
    for (const bare of ['ash', 'beech', 'birch', 'elm', 'maple', 'teak']) expect(fruiting).not.toContain(bare);
    expect(ids({ bearsFruit: true, leafTypes: ['palmate'] })).toEqual(['baobab', 'virginia-creeper']);
  });

  it('searches the English and Scientific Name, ignoring case and outer spaces', () => {
    expect(ids({ query: ' OAK ' })).toEqual(['oak', 'red-oak', 'white-oak']);
    expect(ids({ query: 'prunus' })).toEqual(['almond', 'cherry', 'peach', 'plum']);
    expect(ids({ query: 'fir', leafTypes: ['scale'] })).toEqual([]);
  });

  it('leaves out a Form with no matching Species, and returns no groups when nothing matches', () => {
    expect(forms(catalogue(ALL, { ...NONE, leafTypes: ['needle'] })[0])?.map(([form]) => form)).toEqual(['conifer']);
    expect(catalogue(ALL, { ...NONE, query: 'palm tree' })).toEqual([]);
  });

  it("gives each card its summer thumbnail in the chosen Style and a link to its Species Page carrying the Style", () => {
    const [oak] = catalogue(ALL, { ...NONE, query: 'quercus robur', style: 'low-poly' })[0]!.cards;
    expect(oak).toMatchObject({ id: 'oak', name: 'Oak', scientificName: 'Quercus robur', thumbnail: 'thumbnails/oak-low-poly.jpg', href: 'oak/?style=low-poly' });
  });

  it('gives each card an Open in Editor link with its Species in the chosen Style, as on its Species Page by default', () => {
    const [oak] = catalogue(ALL, { ...NONE, query: 'oak', style: 'painterly' })[0]!.cards;
    expect(oak!.editorHref).toBe('../editor/?start=oak/painterly&seed=1&growth=1&season=0.37');
  });
});

describe('the Catalogue filters in the URL', () => {
  it('writes only the filters that narrow, plus the Style', () => {
    expect(filtersToSearch(NONE)).toBe('?style=realistic');
    expect(filtersToSearch({ habits: ['shrub', 'tree'], leafTypes: ['scale', 'needle'], bearsFruit: true, query: 'red oak', style: 'painterly' })).toBe(
      '?habit=tree,shrub&leaf=needle,scale&fruit=1&q=red+oak&style=painterly',
    );
  });

  it('reads them back', () => {
    const filters: CatalogueFilters = { habits: ['climber', 'shrub'], leafTypes: ['lobed', 'compound'], bearsFruit: true, query: 'oak', style: 'enchanted' };
    expect(filtersFromSearch(filtersToSearch(filters), 'realistic')).toEqual({ ...filters, leafTypes: ['lobed', 'compound'] });
    expect(filtersFromSearch('?leaf=needle&q=pine', 'whimsical')).toEqual({ habits: [], leafTypes: ['needle'], bearsFruit: false, query: 'pine', style: 'whimsical' });
  });

  it('ignores unknown values: no filters and the given Style', () => {
    expect(filtersFromSearch('', 'low-poly')).toEqual({ ...NONE, style: 'low-poly' });
    expect(filtersFromSearch('?habit=fern,shrub&leaf=fern,needle,needle&fruit=yes&style=cubist', 'realistic')).toEqual({ ...NONE, habits: ['shrub'], leafTypes: ['needle'] });
  });
});
