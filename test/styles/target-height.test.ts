// Every Style draws at real size (ADR 0028, superseding ADR 0013's Painterly compression). Target Height is an
// opt-in option of `Style.apply`: a height range the catalogue's real heights map into linearly, keeping the
// order between Species, or a plain scale. It writes the scaled lengths into the Definition.
import { describe, expect, it } from 'vitest';
import { parseDefinition, type PlantDefinition } from '../../src/index';
import { generatePlant } from '../../src/generator';
import { SPECIES_BY_NAME, speciesNames } from '../../src/species';

/** The catalogue heights the range maps from are the Trees' (a Shrub or a Climber takes the lowest Tree's factor, see habits.test.ts). */
const SPECIES_NAMES = speciesNames('tree');
import painterly from '../../src/styles/painterly';
import realistic from '../../src/styles/realistic';
import lowPoly from '../../src/styles/low-poly';
import { CATALOGUE_HEIGHTS } from '../../src/styles/target-height';

const SEEDS = [1, 7, 42];
const TYCOON = { targetHeight: [2, 4] } as const;

/** Top of the grown tree (wood, leaves and Fruit), metres. */
function top(definition: PlantDefinition, seed: number): number {
  const data = generatePlant(parseDefinition(definition), seed);
  let y = 0;
  for (const { positions } of [data.wood, data.leaves, data.fruit]) for (let i = 1; i < positions.length; i += 3) y = Math.max(y, positions[i]!);
  return y;
}
const meanTop = (definition: PlantDefinition) => SEEDS.reduce((sum, seed) => sum + top(definition, seed), 0) / SEEDS.length;

describe('every Style draws at real size (ADR 0028)', () => {
  it('Painterly draws a Species at its real size: the trunk is the Species\' own, as in every other Style', () => {
    for (const id of ['oak', 'redwood', 'juniper'] as const) {
      const species = SPECIES_BY_NAME[id];
      for (const style of [painterly, realistic, lowPoly]) {
        const { trunk } = style.apply(species).tree;
        expect(trunk, `${id} in ${style.name}`).toMatchObject({ length: species.trunk.length, radius: species.trunk.radius });
      }
    }
    expect(meanTop(painterly.apply(SPECIES_BY_NAME.redwood))).toBeGreaterThan(14);
  });

  it('Painterly keeps a real-sized Definition from another Style at its size', () => {
    const real = realistic.apply(SPECIES_BY_NAME.oak);
    expect(painterly.apply(real).tree.trunk).toMatchObject({ length: real.tree.trunk.length, radius: real.tree.trunk.radius });
  });

  it('Painterly\'s own Definitions keep their hand-sized lengths and carry no scale', () => {
    expect(painterly.broadleaf).not.toHaveProperty('styleScale');
    expect(painterly.apply(painterly.broadleaf).tree.trunk).toEqual(painterly.broadleaf.tree.trunk);
  });
});

// The two catalogue-wide tests generate every Species for several Seeds (Tip Branches add wood): slow on CI runners.
describe('Target Height as a height range: the tycoon mapping [2, 4]', () => {
  const small = Object.fromEntries(SPECIES_NAMES.map((id) => [id, painterly.apply(SPECIES_BY_NAME[id], undefined, TYCOON)]));

  it('grows every Species to 2-4 m at full Growth, for every Seed', { timeout: 30_000 }, () => {
    for (const id of SPECIES_NAMES) {
      for (const seed of SEEDS) {
        const height = top(small[id]!, seed);
        expect(height, `${id} seed ${seed}`).toBeGreaterThanOrEqual(2);
        expect(height, `${id} seed ${seed}`).toBeLessThanOrEqual(4);
      }
    }
  });

  it('keeps the order: the lowest Species (juniper, with its Tip Branches) at the bottom of the range, the tallest (redwood) at the top', { timeout: 30_000 }, () => {
    const heights = Object.fromEntries(SPECIES_NAMES.map((id) => [id, meanTop(small[id]!)]));
    const sorted = [...SPECIES_NAMES].sort((a, b) => heights[a]! - heights[b]!);
    expect(sorted[0]).toBe('juniper');
    expect(sorted.at(-1)).toBe('redwood');
    expect(Math.abs(heights.juniper! - 2.2)).toBeLessThan(0.15);
    expect(Math.abs(heights.redwood! - 3.8)).toBeLessThan(0.15);
    // Real heights: the same Species drawn in a real-sized Style. Clearly different heights keep their order.
    const real = Object.fromEntries(SPECIES_NAMES.map((id) => [id, meanTop(realistic.apply(SPECIES_BY_NAME[id]))]));
    for (const a of SPECIES_NAMES) {
      for (const b of SPECIES_NAMES) {
        if (real[a]! > real[b]! * 1.15) expect(heights[a], `${a} taller than ${b}`).toBeGreaterThan(heights[b]!);
      }
    }
  });

  it('a Species taller than any in the catalogue still stays within the range', () => {
    const giant = { ...SPECIES_BY_NAME.redwood, id: 'giant', trunk: { ...SPECIES_BY_NAME.redwood.trunk, length: 40, radius: 2.5 } };
    for (const seed of SEEDS) expect(top(painterly.apply(giant, undefined, TYCOON), seed)).toBeLessThanOrEqual(4);
  });

  it('keeps the order for any height: a 3.9 m tree ends no taller than a 4.2 m one', () => {
    // Juniper is CATALOGUE_HEIGHTS.min tall (checked above): scale it to trees 3.9 m and 4.2 m tall.
    const juniper = SPECIES_BY_NAME.juniper;
    const low = painterly.apply(juniper, undefined, { targetHeight: { scale: 3.9 / CATALOGUE_HEIGHTS.min } });
    const high = painterly.apply(juniper, undefined, { targetHeight: { scale: 4.2 / CATALOGUE_HEIGHTS.min } });
    const [smallLow, smallHigh] = [meanTop(painterly.apply(low, undefined, TYCOON)), meanTop(painterly.apply(high, undefined, TYCOON))];
    expect(smallLow).toBeLessThanOrEqual(smallHigh + 1e-6);
    expect(smallHigh).toBeGreaterThanOrEqual(2);
    expect(smallHigh).toBeLessThanOrEqual(4);
  });

  it('works in any Style: a real-sized redwood in low-poly lands near the top of the range', () => {
    const height = meanTop(lowPoly.apply(SPECIES_BY_NAME.redwood, undefined, TYCOON));
    expect(height).toBeGreaterThan(3.3);
    expect(height).toBeLessThanOrEqual(4);
  });

  it('maps into any range, keeping the order: [10, 20] puts juniper low and redwood high in it', () => {
    const [juniper, redwood] = (['juniper', 'redwood'] as const).map((id) => meanTop(realistic.apply(SPECIES_BY_NAME[id], undefined, { targetHeight: [10, 20] })));
    expect(juniper).toBeGreaterThan(10);
    expect(juniper).toBeLessThan(12);
    expect(redwood).toBeGreaterThan(18);
    expect(redwood).toBeLessThan(20);
  });

  it('scales uniformly: radii, Fruit and Roots keep their proportions to the trunk', () => {
    const { oak } = SPECIES_BY_NAME;
    const { fruit, tree: { trunk, roots, branches } } = small.oak!;
    expect(trunk.length).toBeLessThan(oak.trunk.length / 2);
    expect(trunk.radius / trunk.length).toBeCloseTo(oak.trunk.radius / oak.trunk.length, 6);
    expect(fruit!.size / trunk.length).toBeCloseTo(oak.fruit!.size / oak.trunk.length, 6);
    expect(roots).toMatchObject(oak.roots!);
    expect(branches.map(({ length, radius }) => ({ length, radius }))).toEqual(oak.branches.map(({ length, radius }) => ({ length, radius })));
  });

  it('writes the lengths into the Definition: drawn in another Style later, it keeps its small size', () => {
    const oak = small.oak!;
    expect(realistic.apply(oak).tree.trunk).toMatchObject({ length: oak.tree.trunk.length, radius: oak.tree.trunk.radius });
    expect(meanTop(realistic.apply(oak))).toBeCloseTo(meanTop(oak), 0);
    expect(oak).not.toHaveProperty('styleScale');
  });

  it('overrides are merged after the Target Height', () => {
    expect(painterly.apply(SPECIES_BY_NAME.oak, { tree: { trunk: { length: 8 } } }, TYCOON).tree.trunk.length).toBe(8);
  });
});

describe('Target Height as a plain scale', () => {
  it('grows exactly the same tree, every point (wood, leaves, Fruit, Roots) scaled by the factor', () => {
    const oak = realistic.apply(SPECIES_BY_NAME.oak, { materials: { bark: { groundTint: { color: '#554433', height: 0.6, strength: 0.5 } } } });
    const small = realistic.apply(oak, undefined, { targetHeight: { scale: 0.3 } });
    expect(small.materials.bark.groundTint?.height).toBeCloseTo(0.18, 6);
    for (const seed of SEEDS) {
      const big = generatePlant(parseDefinition(oak), seed);
      const tree = generatePlant(parseDefinition(small), seed);
      expect(tree.skeleton.roots.length).toBeGreaterThan(0);
      for (const part of ['wood', 'leaves', 'fruit'] as const) {
        const [a, b] = [big[part].positions, tree[part].positions];
        expect(b.length, part).toBe(a.length);
        expect(b.length, part).toBeGreaterThan(0);
        let worst = 0;
        for (let i = 0; i < a.length; i++) worst = Math.max(worst, Math.abs(b[i]! - a[i]! * 0.3));
        expect(worst, `${part} seed ${seed}`).toBeLessThan(1e-4);
      }
    }
  });

  it('scale 1 changes nothing', () => {
    expect(lowPoly.apply(SPECIES_BY_NAME.oak, undefined, { targetHeight: { scale: 1 } })).toEqual(lowPoly.apply(SPECIES_BY_NAME.oak));
  });
});

describe('Target Height errors', () => {
  it.each([
    ['an empty range', [4, 2]],
    ['a range from zero', [0, 4]],
    ['a scale of zero', { scale: 0 }],
    ['a negative scale', { scale: -1 }],
    ['a range with a missing end', [2]],
  ])('refuses %s', (_name, targetHeight) => {
    expect(() => painterly.apply(SPECIES_BY_NAME.oak, undefined, { targetHeight: targetHeight as never })).toThrow(/Target Height/);
  });
});
