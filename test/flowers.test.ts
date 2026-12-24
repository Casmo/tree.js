// Flowers (ADR 0026): a fourth plant part next to wood, leaves and Fruit, with its own block, Season
// tracks and Flower Palettes. The v3 blossom leaf recolour migrates to Flowers of type `blossom`.
import { describe, expect, it } from 'vitest';
import { Box3, BufferAttribute, InstancedMesh, Mesh, Vector3 } from 'three/webgpu';
import {
  bakePlant,
  createForest,
  createPlant,
  definitionForSeed,
  DefinitionError,
  DEFAULT_FLOWERING_GROWTH,
  evaluateSeason,
  FLOWER_TYPES,
  flowerSeason,
  hashGeometry,
  hashPlantData,
  leafSeason,
  parseDefinition,
  partSeasonAt,
  pickFlowerPalette,
  pickLeafPalette,
  type SeasonProfileDefinition,
} from '../src/index';
import { generatePlant } from '../src/generator';
import { flowerGeometry } from '../src/generator/flowers';
import type { SkeletonFlower } from '../src/generator/types';

function fieldOf(fn: () => unknown): string | undefined {
  try {
    fn();
  } catch (e) {
    if (e instanceof DefinitionError) return e.field;
    throw e;
  }
  return undefined;
}

const tree = { schemaVersion: 4, habit: 'tree', tree: {} } as const;

describe('the flowers block of a Plant Definition', () => {
  it('is absent unless given: a Definition without Flowers has no flowers block or tracks', () => {
    const parsed = parseDefinition(tree);
    expect('flowers' in parsed).toBe(false);
    expect(Object.keys(parsed.season).sort()).toEqual(['leafColor', 'leafCoverage']);
  });

  it('ships all six Flower Types, and Flowering Growth defaults to about 0.6', () => {
    expect(FLOWER_TYPES).toEqual(['blossom', 'cup', 'umbel', 'raceme', 'spike', 'head']);
    expect(DEFAULT_FLOWERING_GROWTH).toBe(0.6);
  });

  it('fills the missing fields of a given block from the defaults', () => {
    expect(parseDefinition({ ...tree, flowers: { type: 'cup' } }).flowers).toEqual({ type: 'cup', count: 2, size: 0.05, sizeVariation: 0.2 });
  });

  it('takes Flowering Growth and Flower Palettes', () => {
    const palettes = [{ flowerColor: [{ t: 0, value: '#ffffff' }] }, { flowerColor: [{ t: 0, value: '#ff88aa' }] }];
    const parsed = parseDefinition({ ...tree, flowers: { type: 'head', floweringGrowth: 0.5, palettes } });
    expect(parsed.flowers).toMatchObject({ type: 'head', floweringGrowth: 0.5, palettes });
  });

  it.each([
    ['Flower Type', { flowers: { type: 'tulip' } }, 'flowers.type'],
    ['count', { flowers: { count: -1 } }, 'flowers.count'],
    ['size', { flowers: { size: 0 } }, 'flowers.size'],
    ['Flowering Growth', { flowers: { floweringGrowth: 1.2 } }, 'flowers.floweringGrowth'],
    ['empty palette list', { flowers: { palettes: [] } }, 'flowers.palettes'],
    ['palette colour', { flowers: { palettes: [{ flowerColor: [{ t: 0, value: 'pink' }] }] } }, 'flowers.palettes[0].flowerColor[0].value'],
    ['unknown field', { flowers: { colour: '#ffffff' } }, 'flowers.colour'],
    ['flower amount', { season: { flowers: [{ t: 0, value: 2 }] } }, 'season.flowers[0].value'],
    ['flower colour', { season: { flowerColor: [{ t: 0, value: 'white' }] } }, 'season.flowerColor[0].value'],
    ['old blossom track', { season: { blossom: [{ t: 0, value: 1 }] } }, 'season.blossom'],
  ])('rejects a bad %s', (_name, input, field) => {
    expect(fieldOf(() => parseDefinition({ ...tree, ...input }))).toBe(field);
  });
});

describe('v3 blossom migrates to Flowers of type blossom', () => {
  const v3 = (season: Record<string, unknown>) => ({ schemaVersion: 3, season: { leafColor: [{ t: 0, value: '#00ff00' }], leafCoverage: [{ t: 0, value: 1 }], ...season } });

  it('a blossom track with any bloom becomes blossom Flowers with its timing and colour', () => {
    const blossom = [{ t: 0, value: 0 }, { t: 0.06, value: 1 }, { t: 0.15, value: 0 }];
    const def = parseDefinition(v3({ blossom, blossomColor: '#f7c9d6' }));
    expect(def.flowers?.type).toBe('blossom');
    expect(def.season.flowers).toEqual(blossom);
    expect(def.season.flowerColor).toEqual([{ t: 0, value: '#f7c9d6' }]);
    expect(def.season).not.toHaveProperty('blossom');
    expect(def.season).not.toHaveProperty('blossomColor');
  });

  it('an all-zero (or missing) blossom gives no Flowers', () => {
    for (const season of [{ blossom: [{ t: 0, value: 0 }, { t: 0.5, value: 0 }], blossomColor: '#ffffff' }, {}]) {
      const def = parseDefinition(v3(season));
      expect(def).not.toHaveProperty('flowers');
      expect(Object.keys(def.season).sort()).toEqual(['leafColor', 'leafCoverage']);
    }
  });

  it('a v1 or v2 file with blossom migrates through v3 to Flowers too', () => {
    const def = parseDefinition({ schemaVersion: 2, season: { blossom: [{ t: 0.1, value: 0.8 }], blossomColor: '#ffeeee' } });
    expect(def.flowers?.type).toBe('blossom');
    expect(def.season.flowerColor).toEqual([{ t: 0, value: '#ffeeee' }]);
  });
});

describe('flowerSeason (CPU twin of the Flower shader)', () => {
  const part = (rank: number, shift = 0) => ({ shift, coverageRank: rank, flowerRank: 0 });
  /** A spring bloom, white turning pink. */
  const spring: SeasonProfileDefinition = {
    leafColor: [{ t: 0, value: '#00ff00' }],
    leafCoverage: [{ t: 0, value: 1 }],
    flowers: [{ t: 0.05, value: 0 }, { t: 0.1, value: 1 }, { t: 0.15, value: 1 }, { t: 0.2, value: 0 }],
    flowerColor: [{ t: 0.1, value: '#ffffff' }, { t: 0.15, value: '#ff0000' }],
  };

  it('has no Flowers before they open and after they drop', () => {
    expect(flowerSeason(spring, 0, part(0))).toMatchObject({ visible: false, scale: 0 });
    expect(flowerSeason(spring, 0.5, part(0))).toMatchObject({ visible: false, scale: 0 });
  });

  it('opens and drops Flowers in rank order: a Flower shows while the amount is above its rank', () => {
    // amount 0.5 at 0.075 (opening) and at 0.175 (dropping)
    for (const s of [0.075, 0.175]) {
      expect(flowerSeason(spring, s, part(0.4)).visible).toBe(true);
      expect(flowerSeason(spring, s, part(0.6)).visible).toBe(false);
    }
    expect(flowerSeason(spring, 0.12, part(0.99))).toMatchObject({ visible: true, scale: 1 });
  });

  it('follows the flower colour track', () => {
    expect(flowerSeason(spring, 0.1, part(0)).color).toEqual([1, 1, 1]);
    expect(flowerSeason(spring, 0.15, part(0)).color).toEqual([1, 0, 0]);
  });

  it('wraps across the year end: a track with keys at both ends blooms in late winter and early spring', () => {
    const winter: SeasonProfileDefinition = { ...spring, flowers: [{ t: 0, value: 1 }, { t: 0.05, value: 0 }, { t: 0.9, value: 0 }, { t: 1, value: 1 }] };
    expect(flowerSeason(winter, 0.98, part(0.5)).visible).toBe(true);
    expect(flowerSeason(winter, 0.02, part(0.5)).visible).toBe(true);
    expect(flowerSeason(winter, 0.5, part(0)).visible).toBe(false);
    // A Seed's timing shift carries a late-winter Flower over the year end.
    expect(flowerSeason(winter, 0.97, part(0.5, 0.05)).visible).toBe(true);
  });

  it('blooms again for a repeat bloom (several peaks)', () => {
    const repeat: SeasonProfileDefinition = {
      ...spring,
      flowers: [{ t: 0.2, value: 0 }, { t: 0.27, value: 1 }, { t: 0.33, value: 0 }, { t: 0.4, value: 0 }, { t: 0.45, value: 0.6 }, { t: 0.55, value: 0 }],
    };
    expect([0.1, 0.27, 0.37, 0.45, 0.6].map((s) => flowerSeason(repeat, s, part(0.3)).visible)).toEqual([false, true, false, true, false]);
  });

  it('defaults to every Flower open all year in a pale pink', () => {
    const plain: SeasonProfileDefinition = { leafColor: spring.leafColor, leafCoverage: spring.leafCoverage };
    expect(evaluateSeason(plain, 0.5).flowers).toBe(1);
    expect(flowerSeason(plain, 0.5, part(0.99)).visible).toBe(true);
  });

  it('leaves are never recoloured any more: a leaf is its leaf colour, shown by its coverage alone', () => {
    const bare: SeasonProfileDefinition = { ...spring, leafCoverage: [{ t: 0, value: 0 }] };
    expect(leafSeason(bare, 0.12, part(0.5))).toEqual({ visible: false, color: [0, 1, 0] });
  });
});

describe('Flower Palettes', () => {
  const palettes = ['#ffffff', '#ff0000', '#0000ff'].map((value) => ({ flowerColor: [{ t: 0, value }] }));
  const def = parseDefinition({ ...tree, flowers: { type: 'head', palettes } });

  it('the Seed picks one per Plant, deterministically, and every palette gets picked', () => {
    const picks = Array.from({ length: 40 }, (_, seed) => pickFlowerPalette(def, seed));
    expect(pickFlowerPalette(def, 7)).toBe(pickFlowerPalette(def, 7));
    expect(new Set(picks).size).toBe(3);
  });

  it("the picked palette's colours are the flower colour one Seed's Plant is drawn with", () => {
    for (const seed of [1, 2, 3, 4]) {
      const drawn = definitionForSeed(def, seed);
      expect(drawn.season.flowerColor).toEqual(pickFlowerPalette(def, seed)!.flowerColor);
      expect(pickFlowerPalette(drawn, seed + 100)).toEqual(pickFlowerPalette(def, seed));
    }
  });

  it('the pick never shifts the Leaf Palette pick', () => {
    const leafy = parseDefinition({ ...tree, season: { leafPalettes: palettes.map((p) => ({ leafColor: p.flowerColor, accent: '#000000' })) } });
    const both = parseDefinition({ ...tree, season: leafy.season, flowers: { palettes } });
    for (const seed of [1, 2, 3]) expect(pickLeafPalette(both, seed)).toEqual(pickLeafPalette(leafy, seed));
  });

  it('none without Flower Palettes', () => {
    expect(pickFlowerPalette(parseDefinition({ ...tree, flowers: {} }), 1)).toBeNull();
  });
});

describe('Flowers on a Tree (the Generator)', () => {
  const flowering = (flowers: Record<string, unknown>) =>
    parseDefinition({ ...tree, tree: { branches: [{ count: 5 }, { count: 3, start: 0.2 }] }, fruit: { count: 1 }, flowers });

  it.each(FLOWER_TYPES)('draws %s Flowers, the same for the same Seed and different for another', (type) => {
    const def = flowering({ type, count: 1.5 });
    const a = generatePlant(def, 3);
    expect(a.flowers.positions.length).toBeGreaterThan(0);
    expect(a.flowers.indices.length % 3).toBe(0);
    expect(hashGeometry(generatePlant(def, 3).flowers)).toBe(hashGeometry(a.flowers));
    expect(hashGeometry(generatePlant(def, 4).flowers)).not.toBe(hashGeometry(a.flowers));
    // Every Flower Type has its own shape.
    expect(a.flowers.positions.length / a.skeleton.flowers.length).toBeGreaterThan(8);
  });

  it('gives every Flower Type a different shape', () => {
    const hashes = FLOWER_TYPES.map((type) => hashGeometry(generatePlant(flowering({ type }), 3).flowers));
    expect(new Set(hashes).size).toBe(FLOWER_TYPES.length);
  });

  it.each(FLOWER_TYPES.flatMap((type) => [[type, false], [type, true]] as const))('draws a %s (coarse: %s) as a closed solid, wound outward, so it shows from every side', (type, coarse) => {
    const flower = { id: '0', branch: '0', index: 0, attach: 1, position: [0, 0, 0], direction: [0, 1, 0], normal: [1, 0, 0], size: 1, tint: [1, 1, 1] } as SkeletonFlower;
    const { positions, indices } = flowerGeometry([flower], type, 1, 1, { season: 0 }, [], [], coarse);
    const at = (i: number) => new Vector3().fromArray(positions, i * 3);
    const edges = new Set<string>();
    let volume = 0;
    for (let i = 0; i < indices.length; i += 3) {
      const [a, b, c] = [indices[i]!, indices[i + 1]!, indices[i + 2]!];
      for (const edge of [`${a}-${b}`, `${b}-${c}`, `${c}-${a}`]) {
        expect(edges.has(edge), edge).toBe(false);
        edges.add(edge);
      }
      volume += at(a).dot(at(b).cross(at(c))) / 6;
    }
    // Every edge is run once each way: no triangle is turned inside out, and there are no holes.
    for (const edge of edges) expect(edges.has(edge.split('-').reverse().join('-')), edge).toBe(true);
    expect(volume).toBeGreaterThan(0);
  });

  it('adds nothing to wood, leaves and Fruit: a Plant without Flowers is byte-identical', () => {
    const without = generatePlant(parseDefinition({ ...tree, tree: { branches: [{ count: 5 }, { count: 3, start: 0.2 }] }, fruit: { count: 1 } }), 3);
    const withFlowers = generatePlant(flowering({ type: 'cup' }), 3);
    for (const part of ['wood', 'leaves', 'fruit'] as const) expect(hashGeometry(withFlowers[part])).toBe(hashGeometry(without[part]));
    expect(without.flowers.positions.length).toBe(0);
    expect(hashPlantData(withFlowers)).not.toBe(hashPlantData(without));
  });

  it('sits only on the outermost twigs, count per twig with a fraction as a chance', () => {
    const data = generatePlant(flowering({ count: 2 }), 5);
    const level = new Map(data.skeleton.branches.map((b) => [b.path, b.level]));
    const twigs = data.skeleton.branches.filter((b) => b.level === 2).length;
    expect(data.skeleton.flowers.length).toBe(2 * twigs);
    expect(data.skeleton.flowers.every((f) => level.get(f.branch) === 2)).toBe(true);
    const some = generatePlant(flowering({ count: 0.3 }), 5).skeleton.flowers.length;
    expect(some).toBeGreaterThan(0.1 * twigs);
    expect(some).toBeLessThan(0.5 * twigs);
    expect(generatePlant(flowering({ count: 0 }), 5).flowers.positions.length).toBe(0);
  });

  it('appears only from Flowering Growth, and never before its twig is fully grown', () => {
    for (const floweringGrowth of [undefined, 0.3, 0.8]) {
      const data = generatePlant(flowering({ floweringGrowth }), 5);
      const twig = new Map(data.skeleton.branches.map((b, i) => [b.path, data.growth.branches[i]!]));
      data.skeleton.flowers.forEach((f, i) => {
        const window = data.growth.flowers[i]!;
        expect(window.start).toBeGreaterThanOrEqual(floweringGrowth ?? DEFAULT_FLOWERING_GROWTH);
        expect(window.start).toBeGreaterThanOrEqual(twig.get(f.branch)!.end);
        expect(window.end).toBe(1);
      });
    }
  });

  it('poses each Flower Type: racemes hang, spikes and heads stand, the others face out or up', () => {
    const directions = (type: string) => generatePlant(flowering({ type, count: 2 }), 6).skeleton.flowers.map((f) => f.direction[1]);
    expect(Math.max(...directions('raceme'))).toBeLessThan(-0.9);
    for (const type of ['spike', 'head']) expect(Math.min(...directions(type))).toBeGreaterThan(0.9);
    for (const type of ['blossom', 'cup', 'umbel']) {
      const up = directions(type);
      expect(Math.min(...up)).toBeGreaterThan(-0.3);
      // Facing out as well as up, not all standing.
      expect(Math.min(...up)).toBeLessThan(0.8);
    }
  });

  it('rides its twig in the Wind, and a raceme swings like a pendulum', () => {
    const swayOf = (type: string) => {
      const data = generatePlant(flowering({ type }), 5);
      return { data, wind: data.flowers.attributes.aWind.array };
    };
    const { data, wind } = swayOf('cup');
    const leafWind = data.leaves.attributes.aWind.array;
    // Branch sway as its twig's (the outermost reach up to 1), no flutter.
    for (let v = 0; v < wind.length / 3; v++) {
      expect(wind[v * 3 + 1]).toBeGreaterThan(0.2);
      expect(wind[v * 3 + 2]).toBe(0);
    }
    expect(Math.max(...Array.from(leafWind).filter((_, i) => i % 3 === 2))).toBeGreaterThan(0);
    const raceme = swayOf('raceme').wind;
    const pendulum = Array.from(raceme).filter((_, i) => i % 3 === 2);
    expect(Math.min(...pendulum)).toBeLessThan(-0.5);
    expect(Math.max(...pendulum)).toBeLessThanOrEqual(0);
  });

  it('carries its Season timing: its own rank per Flower', () => {
    const data = generatePlant(flowering({}), 5);
    const ranks = new Set<number>();
    for (let v = 0; v < data.flowers.positions.length / 3; v++) ranks.add(partSeasonAt(data.flowers.attributes.aSeason.array, v).coverageRank);
    expect(ranks.size).toBe(data.skeleton.flowers.length);
  });
});

describe('Plant.flowers', () => {
  const cherry = { ...tree, tree: { branches: [{ count: 5 }, { count: 3, start: 0.2 }] }, flowers: { type: 'blossom' as const } };

  it('is a fourth mesh next to wood, leaves and Fruit, empty without Flowers', () => {
    const plant = createPlant(tree, { seed: 1 });
    expect(plant.flowers).toBeInstanceOf(Mesh);
    expect(plant.flowers.name).toBe('flowers');
    expect(plant.children).toContain(plant.flowers);
    expect(plant.flowers.geometry.getAttribute('position').count).toBe(0);
  });

  it("holds the Flower geometry, drawn by the Definition's shading, untextured, Season-driven", () => {
    for (const shading of ['flat', 'toon', 'standard', 'painted'] as const) {
      const plant = createPlant({ ...cherry, materials: { shading } }, { seed: 1 });
      expect(plant.flowers.geometry.getAttribute('position').count).toBe(plant.data.flowers.positions.length / 3);
      expect(plant.flowers.geometry.getAttribute('position').count).toBeGreaterThan(0);
      const material = plant.flowers.material;
      expect(material.userData.plantPart).toBe('flowers');
      expect(material.map).toBeNull();
      expect(material.colorNode).not.toBeNull();
      expect(material.positionNode).not.toBeNull();
    }
  });

  it('changes over Season by a uniform only (shared with the leaves)', () => {
    const plant = createPlant(cherry, { seed: 1 });
    const { geometry, material } = plant.flowers;
    const { version } = material;
    plant.season = 0.6;
    expect(plant.flowers.geometry).toBe(geometry);
    expect(material.version).toBe(version);
  });

  it('the Flowers toggle hides them and shows them again, leaving the other parts alone', () => {
    const plant = createPlant({ ...cherry, fruit: {} }, { seed: 1 });
    plant.flowers.visible = false;
    expect(plant.flowers.visible).toBe(false);
    expect([plant.wood, plant.leaves, plant.fruit].every((mesh) => mesh.visible)).toBe(true);
    plant.flowers.visible = true;
    expect(plant.flowers.visible).toBe(true);
  });

  it('a Seed draws its Flower Palette', () => {
    const palettes = ['#ffffff', '#ff0000'].map((value) => ({ flowerColor: [{ t: 0, value }] }));
    const def = parseDefinition({ ...cherry, flowers: { type: 'head', palettes } });
    for (const seed of [1, 2, 3, 4, 5]) {
      const colour = createPlant(def, { seed }).flowers.material.color.getHexString();
      expect(`#${colour}`).toBe(pickFlowerPalette(def, seed)!.flowerColor[0]!.value);
    }
  });
});

describe('Flowers in a Forest and in a Baked Tree', () => {
  const spring = { leafColor: [{ t: 0, value: '#00ff00' }], leafCoverage: [{ t: 0, value: 1 }], flowers: [{ t: 0, value: 1 }, { t: 0.2, value: 1 }, { t: 0.3, value: 0 }] };
  const cherry = { ...tree, tree: { branches: [{ count: 5 }, { count: 3, start: 0.2 }] }, flowers: { type: 'blossom' as const }, season: spring };
  const placements = Array.from({ length: 6 }, (_, i) => ({ position: [i * 5, 0, 0] as [number, number, number] }));

  it('a Forest Variant draws its Flowers in an instanced flowers mesh, and none without Flowers', () => {
    const forest = createForest(cherry, placements, { variants: 2, seed: 1 });
    for (const variant of forest.variants) {
      expect(variant.flowers).toBeInstanceOf(InstancedMesh);
      expect(variant.flowers!.name).toBe(`forest flowers ${variant.index}`);
      expect(variant.flowers!.geometry.getAttribute('position').count).toBe(variant.data.flowers.positions.length / 3);
      expect(variant.flowers!.count).toBe(variant.wood.count);
      expect(variant.meshes).toContain(variant.flowers);
    }
    const plain = createForest(tree, placements, { variants: 2, seed: 1 });
    for (const variant of plain.variants) expect(variant.flowers).toBeNull();
  });

  it('bakePlant freezes the open Flowers into a flowers mesh, and leaves it out when none are open', () => {
    const plant = createPlant(cherry, { seed: 2 });
    const blooming = bakePlant(plant, { season: 0.1 }).getObjectByName('flowers') as Mesh;
    expect(blooming).toBeInstanceOf(Mesh);
    expect(blooming.geometry.getAttribute('position').count).toBeGreaterThan(0);
    expect(bakePlant(plant, { season: 0.6 }).getObjectByName('flowers')).toBeUndefined();
    // Before Flowering Growth there are none either.
    const young = bakePlant(plant, { season: 0.1, growth: 0.3 }).getObjectByName('flowers') as Mesh | undefined;
    if (young) {
      const p = young.geometry.getAttribute('position');
      const box = new Box3().setFromBufferAttribute(p as BufferAttribute);
      expect(box.getSize(new Vector3()).length()).toBeLessThan(1e-6);
    }
  });
});
