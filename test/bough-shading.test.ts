// Bough Shading (ADR 0040): light and shade in the leaves' vertex colours, bough by bough.
import { describe, expect, it } from 'vitest';
import { withMaterialFeatures, type PlantDefinition } from '../src/index';
import { generateLightPlant, generatePlant, hashGeometry } from '../src/generator';
import { hydrangea, oak } from '../src/species';
import lowPolyStyle from '../src/styles/low-poly';
import painterlyStyle from '../src/styles/painterly';
import realisticStyle from '../src/styles/realistic';
import { plainStyle } from './definitions';

// The Styles without the Material Features they set by default: these tests switch them on themselves.
const lowPoly = plainStyle(lowPolyStyle);
const painterly = plainStyle(painterlyStyle);
const realistic = plainStyle(realisticStyle);

const shaded = <D extends PlantDefinition>(definition: D, boughShading: number) => withMaterialFeatures(definition, { boughShading }) as D;
const plain = realistic.apply(oak);

/** Mean green multiplier of the leaf vertices whose height in the crown (0..1) is in [from, to]. */
function brightness(data: { leaves: { positions: Float32Array; colors?: Float32Array } }, from: number, to: number): number {
  const { positions, colors } = data.leaves;
  const heights = Array.from(positions).filter((_, i) => i % 3 === 1);
  const min = heights.reduce((a, b) => Math.min(a, b));
  const max = heights.reduce((a, b) => Math.max(a, b));
  const picked = heights.map((y, v) => [(y - min) / (max - min), colors![v * 3 + 1]!] as const).filter(([h]) => h >= from && h <= to);
  return picked.reduce((sum, [, g]) => sum + g, 0) / picked.length;
}

describe('Bough Shading', () => {
  it('changes only the leaf colours: same shape, attributes and wood', () => {
    const before = generatePlant(plain, 3);
    const after = generatePlant(shaded(plain, 0.8), 3);
    expect(hashGeometry(after.wood)).toBe(hashGeometry(before.wood));
    expect(hashGeometry({ ...after.leaves, colors: before.leaves.colors })).toBe(hashGeometry(before.leaves));
    expect(after.leaves.colors).not.toEqual(before.leaves.colors);
  });

  it('is off when absent or 0', () => {
    expect(hashGeometry(generatePlant(shaded(plain, 0), 3).leaves)).toBe(hashGeometry(generatePlant(plain, 3).leaves));
  });

  it('is deterministic per Seed', () => {
    const definition = shaded(plain, 1);
    expect(hashGeometry(generatePlant(definition, 5).leaves)).toBe(hashGeometry(generatePlant(definition, 5).leaves));
  });

  it.each([
    ['a Tree', shaded(plain, 1)],
    ['low-poly clumps', shaded(lowPoly.apply(oak), 1)],
    ['a Shrub', shaded(realistic.apply(hydrangea), 1)],
  ])('lights the top of %s and darkens its underside, at the Light level too', (_, definition) => {
    for (const data of [generatePlant(definition, 2), generateLightPlant(definition, 2)]) {
      expect(brightness(data, 0.75, 1)).toBeGreaterThan(1.2);
      expect(brightness(data, 0, 0.25)).toBeLessThan(1);
    }
  });

  it('leaves painted Leaf Masses alone: they paint their own depth', () => {
    const painted = painterly.apply(oak);
    expect(hashGeometry(generatePlant(shaded(painted, 1), 1).leaves)).toBe(hashGeometry(generatePlant(painted, 1).leaves));
  });
});
