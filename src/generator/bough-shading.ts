import type { PlantDefinition } from '../definition';
import { seedRandom } from '../random';
import type { GeometryBuffers, SkeletonLeaf, Vec3 } from './types';

/**
 * Bough Shading (GLOSSARY, ADR 0040): paints light and shade into the leaves' vertex colours, bough by
 * bough, so a crown reads as a few masses instead of one heap of leaves. Every main bough (a first-level
 * branch of a Tree, a Stem of a Shrub) is a mass of its own: dark underneath and inside, light and a little
 * warmer on top and outside, with a slight brightness of its own that sets it off from its neighbours.
 *
 * It only multiplies the vertex colours the leaves already have, so it needs no attribute, no shader math
 * and no pass, and the Light level, the Impostors and a Baked Plant carry it like the leaf tint. Measured on
 * the fully grown Plant. Only + - * / and sqrt, so the same numbers on every machine.
 */

/** What the light and shade are made of: height in the bough, distance from its middle, height in the crown (sum 1). */
const WEIGHTS = { up: 0.6, out: 0.2, crown: 0.2 } as const;
/** Colour multipliers at full amount: the deepest shade is cool, the lightest tops are warm. */
const SHADE: Vec3 = [0.42, 0.5, 0.6];
const LIGHT: Vec3 = [2.3, 2, 1.35];
/** How far a bough's own brightness moves it (± this) at full amount. */
const BOUGH_BRIGHTNESS = 0.14;
/** A bough's half extents are this many times the spread (standard deviation) of its leaves. */
const EXTENT = 1.8;

/** The bough a leaf belongs to: the first-level branch it grows from (`"0.3"`), or on a Shrub its Stem (`"4"`). */
function boughOf(path: string, segments: number): string {
  return path.split('.', segments).join('.');
}

/**
 * The brightest a leaf's vertex colour gets with this Definition, which an Impostor
 * scales its 8-bit atlas by (colours above 1 would be clipped): 1 without Bough Shading, the colours are then
 * the leaf tint alone, as always.
 */
export function leafColorRange(definition: PlantDefinition): number {
  if (!shadesBoughs(definition)) return 1;
  const amount = definition.materials.leaf.boughShading!;
  return 1 + (Math.max(...LIGHT) * (1 + BOUGH_BRIGHTNESS) - 1) * amount;
}

/** Whether a Definition's leaves get Bough Shading: not on a Climber, nor on painted Leaf Masses, which paint their own depth. */
export function shadesBoughs(definition: PlantDefinition): boolean {
  return !!definition.materials.leaf.boughShading && definition.habit !== 'climber' && definition.leaves.shape !== 'mass';
}

const smooth = (x: number): number => {
  const t = Math.min(Math.max(x, 0), 1);
  return t * t * (3 - 2 * t);
};

/**
 * Multiplies Bough Shading into `buffers.colors` (in place). `leaves` are the leaves the buffers draw, in
 * order and with equally many vertices each. Does nothing for a Definition without Bough Shading.
 */
export function shadeBoughs(buffers: GeometryBuffers, leaves: readonly SkeletonLeaf[], definition: PlantDefinition, seed: number): void {
  const { positions, colors } = buffers;
  if (!colors || leaves.length === 0 || !shadesBoughs(definition)) return;
  const amount = definition.materials.leaf.boughShading!;
  const segments = definition.habit === 'tree' ? 2 : 1;
  const perLeaf = positions.length / 3 / leaves.length;

  // Middle and spread of every bough's leaves, and the height range of the whole crown.
  const boughs = new Map<string, { n: number; sum: number[]; squares: number[]; brightness: number }>();
  const own = leaves.map((leaf) => {
    const path = boughOf(leaf.branch, segments);
    let bough = boughs.get(path);
    if (!bough) {
      bough = { n: 0, sum: [0, 0, 0], squares: [0, 0, 0], brightness: (seedRandom(seed, `bough/${path}`) * 2 - 1) * BOUGH_BRIGHTNESS };
      boughs.set(path, bough);
    }
    return bough;
  });
  let bottom = Infinity;
  let top = -Infinity;
  for (let v = 0; v < positions.length / 3; v++) {
    const bough = own[Math.floor(v / perLeaf)]!;
    bough.n++;
    for (let c = 0; c < 3; c++) {
      const p = positions[v * 3 + c]!;
      bough.sum[c]! += p;
      bough.squares[c]! += p * p;
    }
    bottom = Math.min(bottom, positions[v * 3 + 1]!);
    top = Math.max(top, positions[v * 3 + 1]!);
  }
  const height = Math.max(top - bottom, 1e-6);
  const extent = (bough: { n: number; sum: number[]; squares: number[] }, c: number) =>
    Math.max(EXTENT * Math.sqrt(Math.max(bough.squares[c]! / bough.n - (bough.sum[c]! / bough.n) * (bough.sum[c]! / bough.n), 0)), height * 0.02);
  const shapes = new Map([...boughs.values()].map((b) => [b, { middle: b.sum.map((s) => s / b.n), half: [0, 1, 2].map((c) => extent(b, c)) }]));

  for (let v = 0; v < positions.length / 3; v++) {
    const bough = own[Math.floor(v / perLeaf)]!;
    const { middle, half } = shapes.get(bough)!;
    const [x, y, z] = [0, 1, 2].map((c) => (positions[v * 3 + c]! - middle[c]!) / half[c]!) as [number, number, number];
    const up = Math.min(Math.max(y * 0.5 + 0.5, 0), 1);
    const out = Math.min(Math.sqrt(x * x + y * y + z * z), 1);
    const crown = (positions[v * 3 + 1]! - bottom) / height;
    const lit = smooth(WEIGHTS.up * up + WEIGHTS.out * out + WEIGHTS.crown * crown);
    for (let c = 0; c < 3; c++) {
      const painted = (SHADE[c]! + (LIGHT[c]! - SHADE[c]!) * lit) * (1 + bough.brightness);
      colors[v * 3 + c]! *= 1 + (painted - 1) * amount;
    }
  }
}
