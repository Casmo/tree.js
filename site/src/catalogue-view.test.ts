import { describe, expect, it } from 'vitest';
import { catalogue, type CatalogueFilters, type CatalogueSpecies } from './catalogue';
import { renderFilters, renderGroups } from './catalogue-view';
import type { SpeciesName } from '@casmo/tree.js/species';

const species = (id: string, habit: CatalogueSpecies['habit'], form?: CatalogueSpecies['form']): CatalogueSpecies => ({
  id: id as SpeciesName,
  name: id,
  scientificName: '',
  habit,
  ...(form ? { form } : {}),
  leafType: 'broad',
  fruit: false,
});
const NONE: CatalogueFilters = { habits: [], leafTypes: [], bearsFruit: false, query: '', style: 'realistic' };

describe('the Catalogue markup', () => {
  it('renders a section per Habit with its count, and a Form section inside Trees', () => {
    const html = renderGroups(catalogue([species('oak', 'tree', 'broadleaf'), species('pine', 'tree', 'conifer'), species('ivy', 'climber')], NONE));
    const headings = [...html.matchAll(/<(h[23]) id="([^"]+)">([^<]+)/g)].map(([, level, id, text]) => `${level} ${id} ${text!.trim()}`);
    expect(headings).toEqual(['h2 group-tree Trees', 'h3 group-broadleaf Broadleaf', 'h3 group-conifer Conifer', 'h2 group-climber Climbers']);
    expect(html).toContain('<section class="catalogue-group" data-habit="tree" aria-labelledby="group-tree"><h2 id="group-tree">Trees <span class="group-count">2</span></h2>');
    expect(html).toContain('<section class="catalogue-subgroup" data-form="conifer" aria-labelledby="group-conifer"><h3 id="group-conifer">Conifer <span class="group-count">1</span></h3>');
    expect(html).toContain('<section class="catalogue-group" data-habit="climber" aria-labelledby="group-climber"><h2 id="group-climber">Climbers <span class="group-count">1</span></h2><ul class="card-grid"><li class="card" data-species="ivy">');
  });

  it('offers a Habit chip for each Habit given, before the Leaf Type chips', () => {
    const html = renderFilters('realistic', [
      { habit: 'tree', label: 'Trees' },
      { habit: 'shrub', label: 'Shrubs' },
    ]);
    expect(html).toContain('<fieldset class="filter"><legend>Habit</legend><div class="chips"><button type="button" class="chip" aria-pressed="false" data-habit="tree">Trees</button><button type="button" class="chip" aria-pressed="false" data-habit="shrub">Shrubs</button></div></fieldset>');
    expect(html.indexOf('data-habit')).toBeLessThan(html.indexOf('data-leaf'));
  });
});
