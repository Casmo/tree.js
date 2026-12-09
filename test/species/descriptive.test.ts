// Every Species' Scientific Name and short description (spec #169, #170): descriptive only, they ride along
// from the Species data into the Tree Definition and never change how a tree is generated.
import { describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { hashPlantData, parseDefinition, DefinitionError, type SpeciesDefinition } from '../../src/index';
import { generatePlant } from '../../src/generator';
import { SPECIES_BY_NAME, SPECIES_NAMES } from '../../src/species';
import realistic from '../../src/styles/realistic';
import lowPoly from '../../src/styles/low-poly';
import { speciesSources } from '../../scripts/generate-species.mjs';

const fixture = (name: string) => JSON.parse(readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8')) as Record<string, unknown>;

describe('Species Scientific Name and description', () => {
  for (const id of SPECIES_NAMES) {
    const species = SPECIES_BY_NAME[id];

    it(`${id}: has a non-empty Scientific Name and a short description`, () => {
      expect(species.scientificName?.trim()).toBeTruthy();
      expect(species.scientificName).toMatch(/^[A-Z][a-z]+ /); // Genus species, e.g. "Quercus robur"
      expect(species.description?.trim()).toBeTruthy();
      expect(species.description!.length).toBeLessThanOrEqual(320);
      expect(species.description).toMatch(/\.$/);
    });

    it(`${id}: both survive Style.apply and parseDefinition`, () => {
      const definition = parseDefinition(JSON.stringify(realistic.apply(species)));
      expect(definition.scientificName).toBe(species.scientificName);
      expect(definition.description).toBe(species.description);
    });
  }

  it('do not change the generated tree', () => {
    const definition = lowPoly.apply(SPECIES_BY_NAME.oak);
    const bare = structuredClone(definition);
    delete bare.scientificName;
    delete bare.description;
    expect(hashPlantData(generatePlant(parseDefinition(bare), 7))).toBe(hashPlantData(generatePlant(definition, 7)));
  });

  it('are optional in a Definition, and must be text when present', () => {
    const plain = parseDefinition({ schemaVersion: 3 });
    expect(plain.scientificName).toBeUndefined();
    expect(plain.description).toBeUndefined();
    expect(() => parseDefinition({ schemaVersion: 3, scientificName: 42 })).toThrow(DefinitionError);
    expect(() => parseDefinition({ schemaVersion: 3, description: ['x'] })).toThrow(DefinitionError);
  });

  it('are kept through the migration of older Definitions; older ones without them still load', () => {
    for (const name of ['definition-v1.json', 'definition-v2-broadleaf.json', 'definition-v2-conifer.json']) {
      const old = fixture(name);
      expect(() => parseDefinition(old)).not.toThrow();
      const labelled = parseDefinition({ ...old, scientificName: 'Quercus robur', description: 'An old oak.' });
      expect(labelled.scientificName).toBe('Quercus robur');
      expect(labelled.description).toBe('An old oak.');
    }
  });

  it('Style.apply re-styling a Definition keeps them', () => {
    const restyled = lowPoly.apply(realistic.apply(SPECIES_BY_NAME.birch));
    expect(restyled.scientificName).toBe(SPECIES_BY_NAME.birch.scientificName);
    expect(restyled.description).toBe(SPECIES_BY_NAME.birch.description);
  });
});

describe('the species generator', () => {
  const write = (dir: string, species: Partial<SpeciesDefinition>) => {
    mkdirSync(join(dir, 'tree'), { recursive: true });
    writeFileSync(join(dir, 'tree', `${species.id}.json`), JSON.stringify({ habit: 'tree', ...species }));
  };

  it('writes the Scientific Name and description of every Species into the catalog', () => {
    const catalog = speciesSources()['catalog.ts']!;
    for (const id of SPECIES_NAMES) {
      expect(catalog).toContain(SPECIES_BY_NAME[id].scientificName!);
      expect(catalog).toContain(SPECIES_BY_NAME[id].description!);
    }
  });

  it('rejects a Species file without a Scientific Name or description', () => {
    const missingName = mkdtempSync(join(tmpdir(), 'species-'));
    write(missingName, { id: 'oak', name: 'Oak', form: 'broadleaf', description: 'A tree.' });
    expect(() => speciesSources(missingName)).toThrow(/scientificName/);
    const missingDescription = mkdtempSync(join(tmpdir(), 'species-'));
    write(missingDescription, { id: 'oak', name: 'Oak', form: 'broadleaf', scientificName: 'Quercus robur', description: ' ' });
    expect(() => speciesSources(missingDescription)).toThrow(/description/);
  });
});
