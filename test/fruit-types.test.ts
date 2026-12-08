import { describe, expect, it } from 'vitest';
import {
  createPlant,
  fruitSeason,
  parseDefinition,
  partSeasonAt,
  type FruitDefinition,
  type PlantDefinitionInput,
  type SeasonProfileDefinition,
} from '../src/index';
import { hashPlantData } from '../src/generator';

type Vec3 = [number, number, number];

const plantWith = (fruit: Partial<FruitDefinition>, extra: Partial<PlantDefinitionInput> = {}): PlantDefinitionInput => ({
  schemaVersion: 4,
  habit: 'tree',
  tree: { branches: [{ count: 5 }, { count: 3, start: 0.2 }] },
  fruit,
  ...extra,
});

/** Wisteria: 1–3 bean pods per twig, 10–15 cm, hanging straight down. */
const wisteria = plantWith({ type: 'pod', count: 2, size: 0.13, sizeVariation: 0.15, hang: 1 });
/** Clematis: one seedhead per twig end, 3–6 cm, facing out. */
const clematis = plantWith({ type: 'seedhead', count: 1, size: 0.05, sizeVariation: 0.2, hang: 0 });

/** Each Fruit with its own vertices (positions relative to its attachment point, in Fruit sizes) and its frame. */
function fruitShapes(input: PlantDefinitionInput, seed = 7) {
  const { data } = createPlant(input, { seed });
  const { fruit, skeleton } = data;
  const per = fruit.positions.length / 3 / skeleton.fruit.length;
  return skeleton.fruit.map((f, i) => {
    const vertices: Vec3[] = [];
    for (let v = i * per; v < (i + 1) * per; v++) {
      vertices.push([0, 1, 2].map((k) => (fruit.positions[v * 3 + k]! - f.position[k]!) / f.size) as Vec3);
    }
    const side: Vec3 = [
      f.normal[1] * f.direction[2] - f.normal[2] * f.direction[1],
      f.normal[2] * f.direction[0] - f.normal[0] * f.direction[2],
      f.normal[0] * f.direction[1] - f.normal[1] * f.direction[0],
    ];
    return { fruit: f, vertices, side, triangles: fruit.indices.length / 3 / skeleton.fruit.length };
  });
}

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const extent = (values: number[]) => Math.max(...values) - Math.min(...values);

describe('the pod and seedhead Fruit Types', () => {
  it('validate in the fruit block', () => {
    expect(parseDefinition(wisteria).fruit?.type).toBe('pod');
    expect(parseDefinition(clematis).fruit?.type).toBe('seedhead');
  });

  it('are deterministic per Seed', () => {
    for (const input of [wisteria, clematis]) {
      expect(hashPlantData(createPlant(input, { seed: 3 }).data)).toBe(hashPlantData(createPlant(input, { seed: 3 }).data));
      expect(hashPlantData(createPlant(input, { seed: 3 }).data)).not.toBe(hashPlantData(createPlant(input, { seed: 4 }).data));
    }
  });
});

describe('a pod (wisteria)', () => {
  const pods = fruitShapes(wisteria);

  it('grows `count` pods per twig, each 10–15 cm long, hanging straight down from its twig', () => {
    expect(pods.length).toBeGreaterThan(0);
    for (const { fruit, vertices } of pods) {
      expect(fruit.size).toBeGreaterThan(0.1);
      expect(fruit.size).toBeLessThan(0.15 + 1e-6);
      const down = vertices.map((v) => -v[1]);
      expect(Math.max(...down)).toBeGreaterThan(0.9);
      expect(Math.min(...down)).toBeGreaterThan(-0.05);
    }
  });

  it('is flat: much thinner than wide', () => {
    for (const { fruit, vertices, side } of pods) {
      const thickness = extent(vertices.map((v) => dot(v, fruit.normal)));
      const width = extent(vertices.map((v) => dot(v, side)));
      expect(thickness).toBeLessThan(width * 0.5);
      expect(thickness).toBeGreaterThan(0.02);
    }
  });

  it('is curved: its middle lies off the line from its stalk to its tip', () => {
    const { fruit, vertices, side } = pods[0]!;
    const along = vertices.map((v) => dot(v, fruit.direction));
    const across = vertices.map((v) => dot(v, side));
    const centreAt = (lo: number, hi: number) => {
      const near = across.filter((_, i) => along[i]! >= lo && along[i]! <= hi);
      return near.reduce((a, b) => a + b, 0) / near.length;
    };
    const ends = (centreAt(0, 0.1) + centreAt(0.9, 1)) / 2;
    expect(Math.abs(centreAt(0.4, 0.6) - ends)).toBeGreaterThan(0.03);
  });

  it('is gently bumpy along its length where the seeds sit', () => {
    const { fruit, vertices } = pods[0]!;
    const bins = Array.from({ length: 24 }, () => 0);
    for (const v of vertices) {
      const bin = Math.min(Math.max(Math.floor(dot(v, fruit.direction) * bins.length), 0), bins.length - 1);
      bins[bin] = Math.max(bins[bin]!, Math.abs(dot(v, fruit.normal)));
    }
    const bumps = bins.filter((t, i) => i > 0 && i < bins.length - 1 && t > bins[i - 1]! && t > bins[i + 1]!).length;
    expect(bumps).toBeGreaterThanOrEqual(3);
  });
});

describe('a seedhead (clematis)', () => {
  const heads = fruitShapes(clematis);

  it('sits at the end of its twig, one per twig, facing out', () => {
    const twigs = new Set(heads.map((h) => h.fruit.branch));
    expect(twigs.size).toBe(heads.length);
    for (const { fruit } of heads) expect(fruit.attach).toBeGreaterThanOrEqual(0.8);
  });

  it('is a solid core with about 12–20 curling tails radiating out (a spiky puff)', () => {
    for (const { fruit, vertices, triangles } of heads) {
      // The core sits half the seedhead's size out from the twig.
      const centre = fruit.direction.map((d) => d * 0.5) as Vec3;
      const radius = vertices.map((v) => Math.hypot(v[0] - centre[0], v[1] - centre[1], v[2] - centre[2]));
      const reach = Math.max(...radius);
      expect(reach).toBeGreaterThan(0.35);
      expect(reach).toBeLessThan(0.75);
      // The tails' tips are the outermost points.
      const tips = radius.filter((r) => r > reach * 0.85).length;
      expect(tips).toBeGreaterThanOrEqual(12);
      expect(tips).toBeLessThanOrEqual(20);
      expect(triangles).toBeGreaterThan(100);
    }
  });

  it('is simplified by a low-poly Style to a lumpy ball of a few facets', () => {
    const [low] = fruitShapes(plantWith({ ...clematis.fruit, sides: 4 }));
    expect(low!.triangles).toBeLessThanOrEqual(24);
    const radius = low!.vertices.map((v) => Math.hypot(v[0], v[1], v[2] - 0.5));
    expect(extent(radius)).toBeGreaterThan(0.03);
  });
});

describe('pod and seedhead across the Season', () => {
  /** Sets in summer, ripens from green to `ripe`, and stays all winter until spring (wraps the year's end). */
  const lingering = (ripe: string): SeasonProfileDefinition => ({
    leafColor: [{ t: 0, value: '#00ff00' }],
    leafCoverage: [{ t: 0, value: 1 }],
    blossom: [{ t: 0, value: 0 }],
    blossomColor: '#ffffff',
    fruit: [
      { t: 0, value: 1 },
      { t: 0.05, value: 1 },
      { t: 0.15, value: 0 },
      { t: 0.3, value: 0 },
      { t: 0.45, value: 1 },
    ],
    fruitColor: [
      { t: 0.45, value: '#00ff00' },
      { t: 0.75, value: ripe },
    ],
  });

  it.each([
    ['pod', wisteria, '#7a6e5c'],
    ['seedhead', clematis, '#e8e8f0'],
  ] as const)('%s follows the Fruit tracks: green to its ripe colour, staying into winter', (_type, input, ripe) => {
    const season = lingering(ripe);
    const { data } = createPlant({ ...input, season, variation: { season: 0 } }, { seed: 7 });
    const { aSeason } = data.fruit.attributes;
    const states = (s: number) =>
      Array.from({ length: aSeason.array.length / 3 }, (_, v) => fruitSeason(season, s, partSeasonAt(aSeason.array, v)));
    expect(states(0.2).every((f) => !f.visible)).toBe(true);
    for (const winter of [0.8, 0.95, 0.02]) expect(states(winter).every((f) => f.visible)).toBe(true);
    const green = states(0.5)[0]!.color;
    const ripened = states(0.9)[0]!.color;
    expect(green[1]).toBeGreaterThan(green[0] * 5);
    expect(ripened[0]).toBeGreaterThan(ripened[1] * 0.8);
  });
});
