import { describe, expect, it } from 'vitest';
import { parseDefinition, type TreeSpeciesDefinition, type TreeDefinition } from '../src/index';
import { generateLightPlant, generatePlant, hashPlantData, lightDefinition, type GeometryBuffers } from '../src/generator';
import * as collection from '../src/species';
import lowPoly from '../src/styles/low-poly';
import stylized from '../src/styles/stylized';
import realistic from '../src/styles/realistic';

const full = parseDefinition({ schemaVersion: 3 });

describe('lightDefinition', () => {
  it('halves the sides and sections of the trunk and every remaining branch level (at least 3 sides, 1 section)', () => {
    const light = lightDefinition(
      parseDefinition({
        schemaVersion: 3,
        trunk: { sides: 8, sections: 8 },
        branches: [{ sides: 6, sections: 5 }, { sides: 4, sections: 1 }, { sides: 3, sections: 3 }],
      }),
    );
    expect([light.tree.trunk.sides, light.tree.trunk.sections]).toEqual([4, 4]);
    expect(light.tree.branches.map((b) => [b.sides, b.sections])).toEqual([
      [3, 3],
      [3, 1],
    ]);
  });

  it('drops the deepest branch level and enlarges the leaves by the square root of its count, up to 2.5 times', () => {
    const twigs = (count: number) =>
      lightDefinition(parseDefinition({ schemaVersion: 3, leaves: { count: 8, size: 0.2 }, branches: [{}, { count }] }));
    expect(twigs(4).tree.branches).toHaveLength(1);
    expect(twigs(4).leaves.count).toBe(8);
    expect(twigs(4).leaves.size).toBeCloseTo(0.4, 10);
    expect(twigs(16).leaves.size).toBeCloseTo(0.5, 10);
  });

  it('keeps the only branch level (and a deepest level without branches), halving the leaves per branch and enlarging them to the same leaf area', () => {
    const one = lightDefinition(parseDefinition({ schemaVersion: 3, leaves: { count: 7, size: 0.3 }, branches: [{ count: 20 }] }));
    expect(one.tree.branches).toHaveLength(1);
    expect(one.leaves.count).toBe(4);
    expect(one.leaves.size).toBeCloseTo(0.3 * Math.sqrt(7 / 4), 10);
    const empty = lightDefinition(parseDefinition({ schemaVersion: 3, leaves: { count: 1 }, branches: [{}, { count: 0 }] }));
    expect(empty.tree.branches).toHaveLength(2);
    expect(empty.leaves).toMatchObject({ count: 1, size: 0.25 });
  });

  it('draws Fruit coarse (half the sides, at most 5, at least 3)', () => {
    const fruit = (sides?: number) => lightDefinition(parseDefinition({ schemaVersion: 3, fruit: sides === undefined ? {} : { sides } })).fruit!.sides;
    expect(fruit()).toBe(5);
    expect(fruit(12)).toBe(5);
    expect(fruit(4)).toBe(3);
    expect(fruit(3)).toBe(3);
    expect(lightDefinition(full).fruit).toBeUndefined();
  });

  it('halves the sides of Roots and the extra rings of the Root Flare', () => {
    const light = lightDefinition(parseDefinition({ schemaVersion: 3, trunk: { sides: 8, flare: 0.5, flareSections: 3 }, roots: { sides: 7 } }));
    expect(light.tree.roots!.sides).toBe(4);
    expect(light.tree.trunk.flareSections).toBe(2);
    expect(lightDefinition(parseDefinition({ schemaVersion: 3, trunk: { sides: 9 }, roots: {} })).tree.roots!.sides).toBe(3);
  });

  it('merges the override on top of the reductions', () => {
    const light = lightDefinition(full, { tree: { trunk: { sides: 7 } }, leaves: { size: 1 } });
    expect(light.tree.trunk.sides).toBe(7);
    expect(light.tree.trunk.sections).toBe(4);
    expect(light.leaves.size).toBe(1);
    expect(light.tree.branches).toHaveLength(1);
  });

  it('rejects an invalid override like extendDefinition does', () => {
    expect(() => lightDefinition(full, { tree: { trunk: { sides: 2 } } })).toThrow(/trunk.sides/);
  });

  it('never changes the Definition it derives from', () => {
    const copy = structuredClone(full);
    lightDefinition(full, { tree: { trunk: { sides: 7 } } });
    expect(full).toEqual(copy);
  });
});

const triangles = (g: GeometryBuffers) => g.indices.length / 3;
const camelCase = (id: string) => id.replace(/-(\w)/g, (_, c: string) => c.toUpperCase());
/** Every bundled Tree Species in every Style (the Light level is a Tree's for now). */
const bundled: [string, TreeDefinition][] = collection.speciesNames('tree').flatMap((id) => {
  const species = (collection as unknown as Record<string, TreeSpeciesDefinition>)[camelCase(id)]!;
  return [lowPoly, stylized, realistic].map((style) => [`${id} (${style.name})`, style.apply(species)] as [string, TreeDefinition]);
});

describe('generateLightPlant', () => {
  it.each(bundled)('%s: Light wood, leaves and Fruit have fewer triangles than Full', (_, definition) => {
    const full = generatePlant(definition, 7);
    const light = generateLightPlant(definition, 7);
    expect(triangles(light.wood)).toBeLessThan(triangles(full.wood));
    expect(triangles(light.leaves)).toBeLessThan(triangles(full.leaves));
    if (triangles(full.fruit) > 0) expect(triangles(light.fruit)).toBeLessThan(triangles(full.fruit));
    else expect(triangles(light.fruit)).toBe(0);
  });

  const oak = stylized.apply(collection.oak);
  const fir = realistic.apply(collection.douglasFir);

  it('is deterministic per Definition and Seed', () => {
    expect(hashPlantData(generateLightPlant(oak, 3))).toBe(hashPlantData(generateLightPlant(oak, 3)));
    expect(hashPlantData(generateLightPlant(oak, 3))).not.toBe(hashPlantData(generateLightPlant(oak, 4)));
  });

  it.each([
    ['oak', oak],
    ['douglas fir', fir],
    // Its Crown Outline leaves room for the level the Light tree drops (ADR 0043).
    ['walnut', stylized.apply(collection.walnut)],
  ])('%s: every surviving branch starts where it does in the Full tree; only the deepest level is gone', (_, definition) => {
    const full = generatePlant(definition, 11).skeleton.branches;
    const light = generateLightPlant(definition, 11).skeleton.branches;
    const deepest = definition.tree.branches.length;
    const kept = definition.tree.branches.length >= 2 ? full.filter((b) => b.level < deepest) : full;
    expect(light.map((b) => b.path)).toEqual(kept.map((b) => b.path));
    light.forEach((b, i) => {
      expect(b.points[0]!.position).toEqual(kept[i]!.points[0]!.position);
      expect(b.points.at(-1)!.position).toEqual(kept[i]!.points.at(-1)!.position);
    });
  });

  it('keeps branches a Cut removed removed, and grows no leaves where the Full tree has none', () => {
    // Branch 0.1 is Cut; branch 0.0 keeps no twigs, so in the Full tree it bears no leaves.
    // 0.3 is the trunk's Tip Branch, untouched: its twigs' leaves move onto it.
    const sculpted = parseDefinition({
      schemaVersion: 4,
      habit: 'tree',
      tree: {
        branches: [{ count: 3 }, { count: 2 }],
        sculpts: [
          { seed: 11, path: '0.1', action: 'cut' },
          { seed: 11, path: '0.0.0', action: 'cut' },
          { seed: 11, path: '0.0.1', action: 'cut' },
          { seed: 11, path: '0.0.2', action: 'cut' }, // its Tip Branch
        ],
      },
    });
    const light = generateLightPlant(sculpted, 11).skeleton;
    expect(light.branches.map((b) => b.path)).toEqual(['0', '0.0', '0.2', '0.3']);
    expect(new Set(light.leaves.map((l) => l.branch))).toEqual(new Set(['0.2', '0.3']));
  });

  it.each([
    ['oak', oak],
    ['douglas fir with Structural Occlusion', parseDefinition({ ...fir, materials: { ...fir.materials, occlusion: { strength: 0.7 } } })],
  ])('%s: carries the same per-vertex attributes as the Full tree', (_, definition) => {
    const full = generatePlant(definition, 5);
    const light = generateLightPlant(definition, 5);
    for (const part of ['wood', 'leaves', 'fruit'] as const) {
      expect(Object.keys(light[part].attributes).sort()).toEqual(Object.keys(full[part].attributes).sort());
      for (const [name, attribute] of Object.entries(light[part].attributes)) {
        expect(attribute.itemSize, `${part}.${name}`).toBe(full[part].attributes[name]!.itemSize);
        expect(attribute.array.length, `${part}.${name}`).toBe((light[part].positions.length / 3) * attribute.itemSize);
      }
    }
  });

  it('grows, sways and changes with the Season like the Full tree: the trunk carries the same Growth, Wind and Season values', () => {
    const full = generatePlant(oak, 5);
    const light = generateLightPlant(oak, 5);
    expect(light.growth.branches.slice(0, light.skeleton.branches.length)).toEqual(
      full.growth.branches.filter((_, i) => full.skeleton.branches[i]!.level < oak.tree.branches.length),
    );
    // The trunk's base ring (the first vertex) has the same Growth, Season and Wind in both.
    for (const name of ['aGrowth', 'aSeason', 'aWind', 'aLevel', 'aRandom']) {
      const size = full.wood.attributes[name]!.itemSize;
      expect(Array.from(light.wood.attributes[name]!.array.slice(0, size)), name).toEqual(Array.from(full.wood.attributes[name]!.array.slice(0, size)));
    }
    // Light leaves have the Full leaves' timing: from Leaf Start (plus the same Seed/attach stagger) to Growth 1.
    const span = (d: typeof full) => [Math.min(...d.growth.leaves.map((w) => w.start)), Math.max(...d.growth.leaves.map((w) => w.end))];
    const stagger = oak.variation.growth * (1 - 0.1);
    for (const w of light.growth.leaves) {
      expect(w.start).toBeGreaterThanOrEqual(0.1);
      expect(w.start).toBeLessThanOrEqual(0.1 + stagger + 1e-9);
    }
    expect(span(light)[0]).toBeCloseTo(span(full)[0]!, 1);
    expect(span(light)[1]).toBe(span(full)[1]);
  });

  const cherry = stylized.apply(collection.cherry);

  it('keeps a stable half of the Full Flowers, where they are in Full, drawn coarser', () => {
    const full = generatePlant(cherry, 9);
    const light = generateLightPlant(cherry, 9);
    const fullFlowers = full.skeleton.flowers;
    expect(fullFlowers.length).toBeGreaterThan(100);
    const share = light.skeleton.flowers.length / fullFlowers.length;
    expect(share).toBeGreaterThan(0.4);
    expect(share).toBeLessThan(0.6);
    // Each kept Flower is the Full one, with its Growth; the pick is the same every time.
    const byId = new Map(fullFlowers.map((f, i) => [f.id, i]));
    light.skeleton.flowers.forEach((flower, i) => {
      const at = byId.get(flower.id)!;
      expect(flower).toEqual(fullFlowers[at]);
      expect(light.growth.flowers[i]).toEqual(full.growth.flowers[at]);
    });
    expect(generateLightPlant(cherry, 9).skeleton.flowers.map((f) => f.id)).toEqual(light.skeleton.flowers.map((f) => f.id));
    // Coarser: fewer triangles per Flower.
    expect(triangles(light.flowers) / light.skeleton.flowers.length).toBeLessThan(triangles(full.flowers) / fullFlowers.length);
    expect(Object.keys(light.flowers.attributes).sort()).toEqual(Object.keys(full.flowers.attributes).sort());
  });

  it('draws no Flowers for a Plant without them', () => {
    const light = generateLightPlant(oak, 5);
    expect(light.skeleton.flowers).toEqual([]);
    expect(triangles(light.flowers)).toBe(0);
  });

  it('respects the lightDefinition override', () => {
    const plain = generateLightPlant(oak, 5);
    const finer = generateLightPlant(oak, 5, { tree: { trunk: { sides: 12 } }, leaves: { count: 1 } });
    expect(triangles(finer.wood)).toBeGreaterThan(triangles(plain.wood));
    expect(finer.skeleton.leaves.length).toBeLessThan(plain.skeleton.leaves.length);
    expect(finer.skeleton.branches.map((b) => b.points[0]!.position)).toEqual(plain.skeleton.branches.map((b) => b.points[0]!.position));
  });
});
