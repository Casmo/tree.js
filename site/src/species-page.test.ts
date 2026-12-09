import { SPECIES_BY_NAME } from '@casmo/tree.js/species';
import { describe, expect, it } from 'vitest';
import { parseSpeciesName, speciesFacts, speciesImagePath, speciesSnippet, speciesTitle } from './species-page';
import { prerenderSpeciesPage, SPECIES_PAGES, speciesOfPage } from './species-page-build';

describe('the Species Page', () => {
  it('reads its Species id from the page and rejects anything that is not a Species', () => {
    expect(parseSpeciesName('douglas-fir')).toBe('douglas-fir');
    expect(() => parseSpeciesName('oak-tree')).toThrow('Unknown Species "oak-tree"');
    expect(() => parseSpeciesName(undefined)).toThrow();
  });

  it('is titled with the English and Scientific Name', () => {
    expect(speciesTitle(SPECIES_BY_NAME.oak)).toBe('Oak (Quercus robur) - tree.js');
  });

  it('lists Form, Leaf Type, Bark Type and Fruit Type', () => {
    expect(speciesFacts(SPECIES_BY_NAME.oak)).toEqual([
      { label: 'Form', value: 'Broadleaf' },
      { label: 'Leaf Type', value: 'Lobed' },
      { label: 'Bark Type', value: 'Furrowed' },
      { label: 'Fruit Type', value: 'Nut' },
    ]);
    expect(speciesFacts(SPECIES_BY_NAME['douglas-fir']).map((fact) => fact.value)).toEqual(['Conifer', 'Needle', 'Furrowed', 'Cone']);
  });

  it('says how a Climber climbs instead of a Form: clings, twines or scrambles', () => {
    expect(speciesFacts(SPECIES_BY_NAME['common-ivy'])[0]).toEqual({ label: 'How it climbs', value: 'Clings' });
    expect(speciesFacts(SPECIES_BY_NAME['chinese-wisteria'])[0]).toEqual({ label: 'How it climbs', value: 'Twines' });
    expect(speciesFacts(SPECIES_BY_NAME['climbing-rose'])[0]).toEqual({ label: 'How it climbs', value: 'Scrambles' });
    expect(speciesFacts(SPECIES_BY_NAME['common-ivy']).map((fact) => fact.label)).toEqual(['How it climbs', 'Leaf Type', 'Bark Type', 'Fruit Type']);
  });

  it('says a Species without Fruit bears none', () => {
    expect(speciesFacts(SPECIES_BY_NAME.birch)).toContainEqual({ label: 'Fruit Type', value: 'None' });
  });

  it('shows the pre-rendered image of the Species in the Style, next to the Catalogue thumbnails', () => {
    expect(speciesImagePath('douglas-fir', 'low-poly')).toBe('../thumbnails/douglas-fir-low-poly.jpg');
  });

  it('gives a snippet that creates the Species in the Style and Seed through the public entry points', () => {
    expect(speciesSnippet({ species: 'oak', habit: 'tree', style: 'realistic', seed: 1 })).toBe(
      [
        "import { createTree } from '@casmo/tree.js';",
        "import { oak } from '@casmo/tree.js/species';",
        "import realistic from '@casmo/tree.js/styles/realistic';",
        '',
        'const tree = createTree(realistic.apply(oak), { seed: 1 });',
        'scene.add(tree);',
      ].join('\n'),
    );
  });

  it("gives a Climber's snippet a Host: the app's own wall", () => {
    expect(speciesSnippet({ species: 'common-ivy', habit: 'climber', style: 'low-poly', seed: 3 })).toBe(
      [
        "import { createPlant } from '@casmo/tree.js';",
        "import { commonIvy } from '@casmo/tree.js/species';",
        "import lowPoly from '@casmo/tree.js/styles/low-poly';",
        '',
        '// A Climber grows over a Host: any meshes in your scene, here a wall (with the Climber at its foot).',
        'const climber = createPlant(lowPoly.apply(commonIvy), { seed: 3, host: { objects: [wall] } });',
        'scene.add(climber);',
      ].join('\n'),
    );
  });

  it('names multi-word Species and Styles like their exports', () => {
    const snippet = speciesSnippet({ species: 'douglas-fir', habit: 'tree', style: 'stylized-painterly', seed: 42 });
    expect(snippet).toContain("import { douglasFir } from '@casmo/tree.js/species';");
    expect(snippet).toContain("import stylizedPainterly from '@casmo/tree.js/styles/stylized-painterly';");
    expect(snippet).toContain('createTree(stylizedPainterly.apply(douglasFir), { seed: 42 });');
  });
});

describe('the Species Pages in the site', () => {
  it('live at plants/<species-id>/, one per Species', () => {
    expect(SPECIES_PAGES).toContain('plants/oak/index.html');
    expect(speciesOfPage('/plants/douglas-fir/index.html')).toBe('douglas-fir');
    expect(speciesOfPage('plants/oak/index.html')).toBe('oak');
    expect(speciesOfPage('trees/oak/index.html')).toBeUndefined();
    expect(speciesOfPage('plants/index.html')).toBeUndefined();
  });

  it('link back to the Catalogue as "All plants"', () => {
    expect(prerenderSpeciesPage('<!-- species-page -->', 'oak')).toContain('<a href="../" data-site-link><span aria-hidden="true">← </span>All plants</a>');
  });
});
