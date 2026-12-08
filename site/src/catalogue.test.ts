import { describe, expect, it } from 'vitest';
import { catalogue, catalogueSpecies, filtersFromSearch, filtersToSearch, type CatalogueFilters } from './catalogue';
import { treeSpecies } from './catalogue-build';
import { TREE_SPECIES_NAMES } from './species-page';

const ALL = TREE_SPECIES_NAMES.map((id) => catalogueSpecies(id, treeSpecies(id)));
const NONE: CatalogueFilters = { leafTypes: [], bearsFruit: false, query: '', style: 'realistic' };
const ids = (filters: Partial<CatalogueFilters>) => catalogue(ALL, { ...NONE, ...filters }).flatMap((group) => group.cards.map((card) => card.id));

describe('the Catalogue', () => {
  it('shows every Species, broadleaves first, then conifers, each group by name', () => {
    const groups = catalogue(ALL, NONE);
    expect(groups.map((group) => [group.form, group.label, group.cards.length])).toEqual([
      ['broadleaf', 'Broadleaf', 21],
      ['conifer', 'Conifer', 8],
    ]);
    expect(groups[1]!.cards.map((card) => card.name)).toEqual(['Cedar', 'Douglas Fir', 'Hemlock', 'Juniper', 'Pine', 'Redwood', 'Sequoia', 'Spruce']);
    expect(groups[0]!.cards.slice(0, 3).map((card) => card.name)).toEqual(['Almond', 'Apple', 'Ash']);
  });

  it('narrows to the chosen Leaf Types (any of them)', () => {
    expect(ids({ leafTypes: ['needle'] })).toEqual(['douglas-fir', 'hemlock', 'pine', 'redwood', 'spruce']);
    expect(ids({ leafTypes: ['lobed', 'scale'] })).toEqual(['oak', 'red-oak', 'white-oak', 'cedar', 'juniper', 'sequoia']);
  });

  it('narrows to the Species that bear Fruit', () => {
    const fruiting = ids({ bearsFruit: true });
    expect(fruiting).toHaveLength(23);
    for (const bare of ['ash', 'beech', 'birch', 'elm', 'maple', 'teak']) expect(fruiting).not.toContain(bare);
    expect(ids({ bearsFruit: true, leafTypes: ['palmate'] })).toEqual(['baobab']);
  });

  it('searches the English and Scientific Name, ignoring case and outer spaces', () => {
    expect(ids({ query: ' OAK ' })).toEqual(['oak', 'red-oak', 'white-oak']);
    expect(ids({ query: 'prunus' })).toEqual(['almond', 'cherry', 'peach', 'plum']);
    expect(ids({ query: 'fir', leafTypes: ['scale'] })).toEqual([]);
  });

  it('leaves out a Form with no matching Species, and returns no groups when nothing matches', () => {
    expect(catalogue(ALL, { ...NONE, leafTypes: ['needle'] }).map((group) => group.form)).toEqual(['conifer']);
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
    expect(filtersToSearch({ leafTypes: ['scale', 'needle'], bearsFruit: true, query: 'red oak', style: 'painterly' })).toBe(
      '?leaf=needle,scale&fruit=1&q=red+oak&style=painterly',
    );
  });

  it('reads them back', () => {
    const filters: CatalogueFilters = { leafTypes: ['lobed', 'compound'], bearsFruit: true, query: 'oak', style: 'enchanted' };
    expect(filtersFromSearch(filtersToSearch(filters), 'realistic')).toEqual({ ...filters, leafTypes: ['lobed', 'compound'] });
    expect(filtersFromSearch('?leaf=needle&q=pine', 'whimsical')).toEqual({ leafTypes: ['needle'], bearsFruit: false, query: 'pine', style: 'whimsical' });
  });

  it('ignores unknown values: no filters and the given Style', () => {
    expect(filtersFromSearch('', 'low-poly')).toEqual({ ...NONE, style: 'low-poly' });
    expect(filtersFromSearch('?leaf=fern,needle,needle&fruit=yes&style=cubist', 'realistic')).toEqual({ ...NONE, leafTypes: ['needle'] });
  });
});
