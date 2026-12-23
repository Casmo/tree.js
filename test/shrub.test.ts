import { describe, expect, it } from 'vitest';
import {
  createPlant,
  createTree,
  definitionForSeed,
  flowerSeason,
  loadStyle,
  parseDefinition,
  parseSpecies,
  DefinitionError,
  STYLE_NAMES,
  type ShrubDefinitionInput,
} from '../src/index';
import { hydrangea, rugosaRose, SPECIES_BY_NAME, speciesNames } from '../src/species';
import { growPositions } from '../src/growth';
import { hashPlantData } from '../src/generator';

/** A small rose-like Shrub: a clump of thin arching Stems carrying two branch levels. */
const shrub: ShrubDefinitionInput = {
  schemaVersion: 4,
  habit: 'shrub',
  shrub: {
    stems: { count: [8, 12], length: 1.2, clumpRadius: 0.2, fan: 40, arch: 0.3 },
    branches: [{ count: 4 }, { count: 3, start: 0.2 }],
  },
};

describe('a Shrub', () => {
  it('is a Plant, deterministic per Seed and different across Seeds', () => {
    const plant = createPlant(shrub, { seed: 3 });
    expect(plant.isPlant).toBe(true);
    expect(plant.definition.habit).toBe('shrub');
    expect(hashPlantData(plant.data)).toBe(hashPlantData(createPlant(shrub, { seed: 3 }).data));
    expect(hashPlantData(plant.data)).not.toBe(hashPlantData(createPlant(shrub, { seed: 4 }).data));
  });

  it('grows a clump of thin Stems from the ground, a Seed-picked number in the count range, with no Roots', () => {
    const counts = new Set<number>();
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const { skeleton } = createPlant(shrub, { seed }).data;
      const stems = skeleton.branches.filter((b) => b.parent === null);
      expect(stems.length).toBeGreaterThanOrEqual(8);
      expect(stems.length).toBeLessThanOrEqual(12);
      counts.add(stems.length);
      for (const stem of stems) {
        const [x, y, z] = stem.points[0]!.position;
        expect(y).toBe(0);
        expect(Math.hypot(x, z)).toBeLessThanOrEqual(0.2 + 1e-9);
      }
      expect(skeleton.roots).toEqual([]);
    }
    expect(counts.size).toBeGreaterThan(1);
  });

  it('fans its Stems out: edge Stems lean out up to the fan angle, and Arch bends them over', () => {
    const lean = (arch: number) => {
      const { skeleton } = createPlant({ ...shrub, shrub: { ...shrub.shrub, stems: { ...shrub.shrub!.stems, arch } } }, { seed: 9 }).data;
      return skeleton.branches.filter((b) => b.parent === null).map((stem) => {
        const tip = stem.points[stem.points.length - 1]!.position;
        const base = stem.points[0]!.position;
        return { start: (Math.acos(stem.direction[1]) * 180) / Math.PI, tipHeight: tip[1] - base[1] };
      });
    };
    const straight = lean(0);
    const arched = lean(1);
    expect(Math.max(...straight.map((s) => s.start))).toBeLessThanOrEqual(40 + 1e-6);
    expect(Math.max(...straight.map((s) => s.start))).toBeGreaterThan(15);
    const height = (stems: { tipHeight: number }[]) => stems.reduce((sum, s) => sum + s.tipHeight, 0);
    expect(height(arched)).toBeLessThan(height(straight) * 0.9);
  });

  it('sprouts its Stems staggered over Growth: a young Shrub is a sparse tuft, an old one a full clump', () => {
    const { data } = createPlant(shrub, { seed: 3 });
    const stems = data.skeleton.branches.map((b, i) => ({ b, window: data.growth.branches[i]! })).filter(({ b }) => b.parent === null);
    const sprouted = (g: number) => stems.filter(({ window }) => window.start < g).length;
    expect(sprouted(0.02)).toBeGreaterThanOrEqual(1);
    expect(sprouted(0.02)).toBeLessThan(stems.length / 2);
    expect(sprouted(0.25)).toBeGreaterThan(sprouted(0.02));
    expect(sprouted(0.7)).toBe(stems.length);
    // Visible: the wood reaches far less high when young.
    const top = (g: number) => Math.max(...Array.from(growPositions(data.wood, g)).filter((_, i) => i % 3 === 1));
    expect(top(0.1)).toBeLessThan(top(1) * 0.5);
  });

  it('sways its Stems like branches, from the ground up, unlike the stiff trunk of a Tree', () => {
    const stemSway = (wood: { positions: Float32Array; attributes: { aWind: { array: Float32Array } } }, stemVertices: number) =>
      Math.max(...Array.from(wood.attributes.aWind.array).filter((_, i) => i % 3 === 1 && i / 3 < stemVertices));
    const shrubPlant = createPlant(shrub, { seed: 3 });
    // The first Stem's vertices come first in the wood buffer: sides + 1 per ring, a ring per point, plus a tip.
    const stem = shrubPlant.data.skeleton.branches[0]!;
    expect(stemSway(shrubPlant.data.wood, stem.points.length * 6 + 1)).toBeGreaterThan(0.2);
    const tree = createTree({ schemaVersion: 4, habit: 'tree', tree: {} }, { seed: 3 });
    const trunk = tree.data.skeleton.branches[0]!;
    expect(stemSway(tree.data.wood, trunk.points.length * 9 + 1)).toBe(0);
  });
});

describe('the shrub Habit Block', () => {
  it('fills a partial block from the Shrub defaults', () => {
    const definition = parseDefinition({ schemaVersion: 4, habit: 'shrub', shrub: {} });
    expect(definition.habit).toBe('shrub');
    expect(definition.shrub.stems.count[0]).toBeLessThanOrEqual(definition.shrub.stems.count[1]);
    expect(definition.shrub.sculpts).toEqual([]);
  });

  it('refuses a Tree shape in a Shrub, a bad count range and a trunk', () => {
    expect(() => parseDefinition({ schemaVersion: 4, habit: 'shrub', shrub: {}, tree: {} })).toThrow(DefinitionError);
    expect(() => parseDefinition({ schemaVersion: 4, habit: 'shrub', shrub: { stems: { count: [5, 3] } } })).toThrow(/shrub\.stems\.count\.1/);
    expect(() => parseDefinition({ schemaVersion: 4, habit: 'shrub', shrub: { stems: { count: [0, 3] } } })).toThrow(/shrub\.stems\.count/);
    expect(() => parseDefinition({ schemaVersion: 4, habit: 'shrub', shrub: { trunk: {} } })).toThrow(/shrub\.trunk/);
  });
});

describe('Sculpts on a Shrub', () => {
  const sculpted = (sculpts: object[], seed = 3) =>
    createPlant({ ...shrub, shrub: { ...shrub.shrub, sculpts } } as ShrubDefinitionInput, { seed }).data;
  const paths = (data: ReturnType<typeof sculpted>) => data.skeleton.branches.map((b) => b.path);

  it('cut a Stem and everything growing from it, on their own Seed only', () => {
    const before = paths(sculpted([]));
    const after = paths(sculpted([{ action: 'cut', seed: 3, path: '2' }]));
    expect(before.some((p) => p.startsWith('2.'))).toBe(true);
    expect(after.filter((p) => p === '2' || p.startsWith('2.'))).toEqual([]);
    expect(after).toEqual(before.filter((p) => p !== '2' && !p.startsWith('2.')));
    expect(paths(sculpted([{ action: 'cut', seed: 4, path: '2' }], 3))).toEqual(before);
  });

  it('move a branch with everything on it, about its base', () => {
    const plain = sculpted([]);
    const moved = sculpted([{ action: 'move', seed: 3, path: '1.0', rotation: [0, 0, 0], scale: 2 }]);
    const tip = (data: typeof plain, path: string) => data.skeleton.branches.find((b) => b.path === path)!.points.at(-1)!.position;
    const base = plain.skeleton.branches.find((b) => b.path === '1.0')!.points[0]!.position;
    const grown = tip(moved, '1.0').map((v, k) => v - base[k]!);
    const was = tip(plain, '1.0').map((v, k) => v - base[k]!);
    grown.forEach((v, k) => expect(v).toBeCloseTo(was[k]! * 2, 6));
    expect(tip(moved, '0')).toEqual(tip(plain, '0'));
  });

  it('paint leaf coverage on a Stem', () => {
    const bare = sculpted([{ action: 'leaves', seed: 3, path: '0', coverage: 0 }]);
    expect(bare.skeleton.leaves.filter((l) => l.branch === '0' || l.branch.startsWith('0.'))).toEqual([]);
    expect(bare.skeleton.leaves.length).toBeGreaterThan(0);
  });
});

describe('the Shrub Species', () => {
  it('are in the catalogue under Habit Shrub, and validate', () => {
    expect(speciesNames('shrub')).toEqual(['boxwood', 'elderberry', 'forsythia', 'hazel', 'hydrangea', 'lavender', 'lilac', 'red-osier-dogwood', 'rhododendron', 'rugosa-rose']);
    for (const species of speciesNames('shrub').map((id) => SPECIES_BY_NAME[id])) {
      expect(species.habit).toBe('shrub');
      expect(parseSpecies(species)).toEqual(species);
    }
  });

  it('apply and grow in every Style, with their Flowers', async () => {
    for (const name of STYLE_NAMES) {
      const style = await loadStyle(name);
      for (const species of [rugosaRose, hydrangea]) {
        const definition = style.apply(species);
        expect(definition.habit).toBe('shrub');
        const { data } = createPlant(definition, { seed: 1 });
        expect(data.skeleton.flowers.length).toBeGreaterThan(0);
        expect(data.leaves.positions.length).toBeGreaterThan(0);
      }
    }
  });

  it('scale with a Target Height: Stems, clump and Flowers together', async () => {
    const realistic = await loadStyle('realistic');
    const real = realistic.apply(hydrangea);
    const big = realistic.apply(hydrangea, undefined, { targetHeight: { scale: 2 } });
    expect(big.shrub.stems).toMatchObject({ length: real.shrub.stems.length * 2, radius: real.shrub.stems.radius * 2, clumpRadius: real.shrub.stems.clumpRadius * 2 });
    expect(big.flowers!.size).toBeCloseTo(real.flowers!.size * 2, 9);
  });

  it('Rugosa Rose: pink or white cup Flowers in repeat bloom, red round hips into winter', () => {
    expect(rugosaRose.flowers?.type).toBe('cup');
    expect(rugosaRose.fruit?.type).toBe('round');
    const definition = parseDefinition({ schemaVersion: 4, habit: 'shrub', shrub: {}, flowers: rugosaRose.flowers, season: rugosaRose.season });
    const amount = (t: number) => flowerSeason(definition.season, t, { shift: 0, coverageRank: 0.5, flowerRank: 0 }).visible;
    // In bloom in June, fewer in late July, a second flush in August, none in winter.
    expect(amount(0.28)).toBe(true);
    expect(amount(0.38)).toBe(false);
    expect(amount(0.45)).toBe(true);
    expect(amount(0.85)).toBe(false);
  });

  it('Hydrangea: mophead heads in white, pink or blue that fade to papery brown and stay through winter', () => {
    expect(hydrangea.flowers?.type).toBe('head');
    const palettes = hydrangea.flowers!.palettes!;
    expect(palettes.length).toBe(3);
    const definition = parseDefinition({ schemaVersion: 4, habit: 'shrub', shrub: {}, flowers: hydrangea.flowers, season: hydrangea.season });
    const summer = new Set<string>();
    for (let seed = 0; seed < 40; seed++) {
      const { season } = definitionForSeed(definition, seed);
      // Even the last Flower to open (rank near 1) is there from summer through winter, until early spring.
      const head = (t: number) => flowerSeason(season, t, { shift: 0, coverageRank: 0.95, flowerRank: 0 });
      for (const t of [0.35, 0.6, 0.75, 0.85, 0.95, 0.02]) expect(head(t).visible).toBe(true);
      expect(head(0.15).visible).toBe(false);
      for (const t of [0.75, 0.9]) {
        const [r, g, b] = head(t).color;
        expect(r).toBeGreaterThan(g);
        expect(g).toBeGreaterThan(b);
        expect(r).toBeLessThan(0.5);
      }
      summer.add(head(0.35).color.map((c) => c.toFixed(2)).join());
    }
    expect(summer.size).toBe(3);
  });
});
