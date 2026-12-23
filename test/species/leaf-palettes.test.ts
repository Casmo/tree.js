import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { parseSpecies } from '../../src/species/parse';
import { pickLeafPalette } from '../../src/season';

const dir = new URL('../../src/species/data/tree/', import.meta.url);
const species = readdirSync(dir).map((file) => parseSpecies(readFileSync(new URL(file, dir), 'utf8')));
const withPalettes = species.filter((s) => s.season.leafPalettes);

describe('Leaf Palettes of the Tree Species', () => {
  it('are on the Species whose real trees differ in leaf colour', () => {
    expect(withPalettes.map((s) => s.id)).toEqual(expect.arrayContaining(['beech', 'cherry', 'maple', 'oak', 'pear', 'red-oak', 'white-oak']));
  });

  it.each(withPalettes.map((s) => [s.id, s] as const))('%s: the first is its own leaf colours, all differ, and Seeds pick each', (_, s) => {
    const palettes = s.season.leafPalettes!;
    expect(palettes[0]!.leafColor).toEqual(s.season.leafColor);
    expect(new Set(palettes.map((p) => JSON.stringify(p.leafColor))).size).toBe(palettes.length);
    const picked = new Set(Array.from({ length: 100 }, (_, seed) => pickLeafPalette(s, seed)));
    expect(picked.size).toBe(palettes.length);
  });
});
