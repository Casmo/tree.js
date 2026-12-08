// Species Version (ADR 0035): one Species concept for every Habit, with `habit` and `speciesVersion`, a validator
// and a migration chain run by the catalogue loader and Style.apply. Pre-1.0 Species (no `speciesVersion`, version 0)
// have no `habit` and are Trees.
import { describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadSpecies, SPECIES_BY_NAME, SPECIES_HABITS, SPECIES_NAMES, speciesNames } from '../../src/species';
import { speciesSources } from '../../scripts/generate-species.mjs';
import { CURRENT_SPECIES_VERSION, parseSpecies, SpeciesError, SEASON_PROFILES, type PlantDefinition } from '../../src/index';
import lowPoly from '../../src/styles/low-poly';

/** A pre-1.0 Species, as shipped by 0.x: no `habit`, no `speciesVersion`. */
const preOne = {
  id: 'test-oak',
  name: 'Test oak',
  form: 'broadleaf',
  trunk: { length: 3.5, radius: 0.3, taper: 0.5, lengthVariation: 0.15, bend: 0.12 },
  branches: [{ count: 6, start: 0.45, end: 0.92, angle: 55, angleVariation: 0.2, spiral: 137.5, length: 0.55, lengthVariation: 0.2, radius: 0.55, taper: 0.45, bend: 0.15, gravity: 0.05 }],
  foliage: { type: 'lobed', density: 0.5, size: 0.35, sizeVariation: 0.25, start: 0.4, angle: 35 },
  bark: { type: 'plated', color: '#6e5a48' },
  season: SEASON_PROFILES.deciduous,
  wind: { trunk: 0.15, branches: 0.4, leaves: 0.6, frequency: 1 },
  variation: { color: 0.1, growth: 0.1, season: 0.05 },
};
const current = { ...preOne, habit: 'tree', speciesVersion: 1 };

describe('parseSpecies', () => {
  it('is at Species Version 1', () => {
    expect(CURRENT_SPECIES_VERSION).toBe(1);
  });

  it('returns a current Species as is (a fresh object)', () => {
    const parsed = parseSpecies(current);
    expect(parsed).toEqual(current);
    expect(parsed).not.toBe(current);
  });

  it('migrates a pre-1.0 Species without `habit` to a Tree at Species Version 1', () => {
    expect(parseSpecies(preOne)).toEqual({ ...preOne, habit: 'tree', speciesVersion: 1 });
  });

  it("migrates a pre-1.0 Species' blossom to Flowers of type blossom, and drops an all-zero blossom (ADR 0026)", () => {
    const blossom = [{ t: 0, value: 0 }, { t: 0.06, value: 1 }, { t: 0.15, value: 0 }];
    const cherry = parseSpecies({ ...preOne, season: { ...preOne.season, blossom, blossomColor: '#f7c9d6' } });
    expect(cherry.flowers).toEqual({ type: 'blossom' });
    expect(cherry.season).toEqual({ ...preOne.season, flowers: blossom, flowerColor: [{ t: 0, value: '#f7c9d6' }] });
    const bare = parseSpecies({ ...preOne, season: { ...preOne.season, blossom: [{ t: 0, value: 0 }], blossomColor: '#ffffff' } });
    expect(bare).toEqual({ ...preOne, habit: 'tree', speciesVersion: 1 });
  });

  it('validates a Species\' Flowers with the Plant Definition\'s rules', () => {
    expect(parseSpecies({ ...current, flowers: { type: 'cup', count: 1, size: 0.08, sizeVariation: 0.2 } }).flowers?.type).toBe('cup');
    expect(() => parseSpecies({ ...current, flowers: { type: 'tulip' } })).toThrow(/flowers\.type/);
  });

  it('accepts a JSON string and never mutates its input', () => {
    const input = structuredClone(preOne);
    expect(parseSpecies(JSON.stringify(preOne))).toEqual(parseSpecies(input));
    expect(input).toEqual(preOne);
  });

  it('refuses a newer Species Version with an "upgrade the library" error', () => {
    expect(() => parseSpecies({ ...current, speciesVersion: 2 })).toThrow(/speciesVersion is 2, newer .*upgrade the library/);
    expect(() => parseSpecies({ ...current, speciesVersion: 0.5 })).toThrow(SpeciesError);
  });

  it('refuses an unknown Habit, naming the field', () => {
    const error = catchError(() => parseSpecies({ ...current, habit: 'cactus' }));
    expect(error).toBeInstanceOf(SpeciesError);
    expect((error as SpeciesError).field).toBe('habit');
    expect(error.message).toMatch(/Invalid Species "test-oak": habit must be one of "tree"/);
  });

  it.each([
    ['an unknown field', { ...current, colour: 'red' }, 'colour'],
    ['a missing id', { ...current, id: undefined }, 'id'],
    ['an id that is not kebab-case', { ...current, id: 'Test Oak' }, 'id'],
    ['a missing name', { ...current, name: undefined }, 'name'],
    ['an unknown Form', { ...current, form: 'palm' }, 'form'],
    ['an unknown Leaf Type', { ...current, foliage: { ...current.foliage, type: 'fern' } }, 'foliage.type'],
    ['an unknown foliage field', { ...current, foliage: { ...current.foliage, count: 3 } }, 'foliage.count'],
    ['a bad bark colour', { ...current, bark: { ...current.bark, color: 'brown' } }, 'bark.color'],
    ['a negative trunk length', { ...current, trunk: { ...current.trunk, length: -1 } }, 'trunk.length'],
    ['polygon detail (the Style chooses it)', { ...current, trunk: { ...current.trunk, sides: 8 } }, 'trunk.sides'],
    ['polygon detail on a branch level', { ...current, branches: [{ ...current.branches[0], sections: 2 }] }, 'branches[0].sections'],
    ['a bad branch angle', { ...current, branches: [{ ...current.branches[0], angle: 200 }] }, 'branches[0].angle'],
    ['a bad Season track', { ...current, season: { ...current.season, leafCoverage: [{ t: 2, value: 1 }] } }, 'season.leafCoverage[0].t'],
    ['a bad Wind Response', { ...current, wind: { ...current.wind, leaves: 3 } }, 'wind.leaves'],
    ['Sculpts (a Species has none)', { ...current, sculpts: [] }, 'sculpts'],
  ])('refuses %s', (_, input, field) => {
    const error = catchError(() => parseSpecies(input));
    expect(error).toBeInstanceOf(SpeciesError);
    expect((error as SpeciesError).field).toBe(field);
  });

  it('refuses a missing `habit` once the Species has a Species Version', () => {
    const withoutHabit: Record<string, unknown> = { ...current };
    delete withoutHabit.habit;
    expect(catchError(() => parseSpecies(withoutHabit)).message).toMatch(/habit is missing/);
  });
});

describe('Style.apply and Species Versions', () => {
  it('draws a pre-1.0 Species the same as its migrated Species', () => {
    expect(lowPoly.apply(preOne as never)).toEqual(lowPoly.apply(parseSpecies(preOne)));
    expect((lowPoly.apply(preOne as never) as PlantDefinition).habit).toBe('tree');
  });

  it('refuses an invalid Species', () => {
    expect(() => lowPoly.apply({ ...current, foliage: { ...current.foliage, type: 'fern' } } as never)).toThrow(SpeciesError);
  });
});

function catchError(run: () => unknown): Error {
  try {
    run();
  } catch (error) {
    return error as Error;
  }
  throw new Error('expected an error');
}

describe('the Species catalogue', () => {
  it('lists every Species, or only the Species of one Habit', () => {
    expect(speciesNames()).toEqual(SPECIES_NAMES);
    expect(speciesNames('tree')).toEqual(SPECIES_NAMES.filter((id) => SPECIES_HABITS[id] === 'tree'));
    expect(speciesNames('tree')).toContain('oak');
  });

  it('knows the Habit of every Species without loading it', () => {
    for (const id of SPECIES_NAMES) expect(SPECIES_HABITS[id]).toBe(SPECIES_BY_NAME[id].habit);
  });

  it('serves every Species from species/<habit>/<id>.json, with `habit` and `speciesVersion`, valid as is', () => {
    for (const id of SPECIES_NAMES) {
      const file = JSON.parse(readFileSync(new URL(`../../src/species/data/${SPECIES_HABITS[id]}/${id}.json`, import.meta.url), 'utf8'));
      expect(file.habit, id).toBe(SPECIES_HABITS[id]);
      expect(file.speciesVersion, id).toBe(CURRENT_SPECIES_VERSION);
      expect(parseSpecies(file), id).toEqual(file);
    }
  });

  it('loadSpecies validates and migrates what it loads', async () => {
    expect(await loadSpecies('oak')).toEqual(SPECIES_BY_NAME.oak);
  });
});

describe('the species generator', () => {
  const species = (id: string, habit?: string) => ({ id, name: id, form: 'broadleaf', scientificName: 'Quercus robur', description: 'A tree.', ...(habit ? { habit } : {}) });
  const dataDir = (files: Record<string, object>) => {
    const dir = mkdtempSync(join(tmpdir(), 'species-'));
    for (const [path, data] of Object.entries(files)) {
      mkdirSync(join(dir, path, '..'), { recursive: true });
      writeFileSync(join(dir, path), JSON.stringify(data));
    }
    return dir;
  };

  it('reads one folder per Habit and writes each Species\' Habit into the catalogue', () => {
    const sources = speciesSources(dataDir({ 'tree/oak.json': species('oak', 'tree'), 'tree/ash.json': species('ash', 'tree') }));
    expect(sources['loaders.ts']).toContain("'oak': () => import('./data/tree/oak.json')");
    expect(sources['loaders.ts']).toContain("export const SPECIES_HABITS = {\n  'ash': 'tree',\n  'oak': 'tree',\n}");
    expect(sources['catalog.ts']).toContain("import oakData from './data/tree/oak.json';");
  });

  it('rejects the same id in two Habits', () => {
    const dir = dataDir({ 'tree/ivy.json': species('ivy', 'tree'), 'climber/ivy.json': species('ivy', 'climber') });
    expect(() => speciesSources(dir)).toThrow(/"ivy".*climber.*tree|"ivy".*tree.*climber/);
  });

  it('rejects a Species outside a Habit folder, or in the folder of another Habit', () => {
    expect(() => speciesSources(dataDir({ 'oak.json': species('oak', 'tree') }))).toThrow(/Habit folder/);
    expect(() => speciesSources(dataDir({ 'tree/oak.json': species('oak') }))).toThrow(/habit/);
    expect(() => speciesSources(dataDir({ 'shrub/oak.json': species('oak', 'tree') }))).toThrow(/habit/);
  });
});
