import type { HexColor, Keyframe, SeasonProfileDefinition, VariationDefinition } from '../definition';
import { DEFAULT_FLOWER_AMOUNT, DEFAULT_FLOWER_COLOR, DEFAULT_FRUIT_AMOUNT, DEFAULT_FRUIT_COLOR } from '../definition/defaults';
import { seedRandom } from '../random';
import { pow } from '../math';

/**
 * Pure JS evaluator of the Season Profile: the CPU twin of the TSL nodes in `./nodes.ts`.
 * No three.js, Node-safe. The Baked Tree export uses it to bake Season into geometry and
 * colours; the shader evaluates exactly the same maths per leaf.
 */

/** Linear RGB, 0..1 per channel. */
export type RGB = [number, number, number];

/** Smallest keyframe span used as a divisor (two keys at the same `t` make a step). */
export const KEYFRAME_EPSILON = 1e-5;

/** Interpolation weight of the segment `t0..t1` at `s` (0 before, 1 after). */
export function segmentWeight(s: number, t0: number, t1: number): number {
  return Math.min(Math.max((s - t0) / Math.max(t1 - t0, KEYFRAME_EPSILON), 0), 1);
}

function mixValue<V extends number | number[]>(a: V, b: V, f: number): V {
  if (typeof a === 'number') return (a + ((b as number) - a) * f) as V;
  return a.map((x, i) => x + ((b as number[])[i]! - x) * f) as V;
}

/**
 * Samples a keyframe track at Season `s`: linear between keys, holding the first value
 * before the first key and the last value after the last one. Computed as a chain of
 * mixes (one per segment), the same chain the shader runs.
 */
export function sampleTrack<V extends number | number[]>(track: readonly Keyframe<V>[], s: number): V {
  let out = track[0]!.value;
  for (let i = 0; i < track.length - 1; i++) {
    out = mixValue(out, track[i + 1]!.value, segmentWeight(s, track[i]!.t, track[i + 1]!.t));
  }
  return out;
}

/** Brings any Season into 0..1: values inside 0..1 (including 1, the last day of winter) are kept, others wrap around the year. */
export function wrapSeason(s: number): number {
  return s >= 0 && s <= 1 ? s : s - Math.floor(s);
}

/** sRGB transfer curve -> linear, per channel (as three.js `SRGBToLinear`). */
export function srgbToLinear(c: number): number {
  return c < 0.04045 ? c * 0.0773993808 : pow(c * 0.9478672986 + 0.0521327014, 2.4);
}

/** `#rrggbb` -> linear RGB. */
export function hexToLinear(hex: HexColor): RGB {
  const n = parseInt(hex.slice(1), 16);
  return [srgbToLinear(((n >> 16) & 255) / 255), srgbToLinear(((n >> 8) & 255) / 255), srgbToLinear((n & 255) / 255)];
}

/** The Season Profile's values at one Season. Colours are linear RGB. */
export interface SeasonState {
  /** The Season the tracks were sampled at (after shift and wrap). */
  season: number;
  leafColor: RGB;
  /** 0 = bare .. 1 = full. */
  leafCoverage: number;
  /** Flower amount: 0 = none .. 1 = every Flower open at full size (1 without a `flowers` track). */
  flowers: number;
  /** Flower colour (the default pale pink without a `flowerColor` track). */
  flowerColor: RGB;
  /** Fruit amount: 0 = none .. 1 = all Fruit at full size (1 without a `fruit` track). */
  fruit: number;
  /** Fruit colour (the default red without a `fruitColor` track). */
  fruitColor: RGB;
}

/** A Season Profile's Fruit tracks, with the defaults for absent ones. */
export function fruitTracks(profile: SeasonProfileDefinition): { fruit: Keyframe<number>[]; fruitColor: Keyframe<HexColor>[] } {
  return { fruit: profile.fruit ?? DEFAULT_FRUIT_AMOUNT, fruitColor: profile.fruitColor ?? DEFAULT_FRUIT_COLOR };
}

/** A Season Profile's Flower tracks, with the defaults for absent ones. */
export function flowerTracks(profile: SeasonProfileDefinition): { flowers: Keyframe<number>[]; flowerColor: Keyframe<HexColor>[] } {
  return { flowers: profile.flowers ?? DEFAULT_FLOWER_AMOUNT, flowerColor: profile.flowerColor ?? DEFAULT_FLOWER_COLOR };
}

const linearTrack = (track: readonly Keyframe<HexColor>[]) => track.map((k) => ({ t: k.t, value: hexToLinear(k.value) }));

/**
 * Evaluates the Season Profile at `season`, shifted by `shift` (a Seed's timing offset,
 * see {@link seasonShift}) and wrapped around the year.
 */
export function evaluateSeason(profile: SeasonProfileDefinition, season: number, shift = 0): SeasonState {
  const s = wrapSeason(season + shift);
  return {
    season: s,
    leafColor: sampleTrack(
linearTrack(profile.leafColor), s),
    leafCoverage: sampleTrack(profile.leafCoverage, s),
    flowers: sampleTrack(flowerTracks(profile).flowers, s),
    flowerColor: sampleTrack(linearTrack(flowerTracks(profile).flowerColor), s),
    fruit: sampleTrack(fruitTracks(profile).fruit, s),
    fruitColor: sampleTrack(linearTrack(fruitTracks(profile).fruitColor), s),
  };
}

/**
 * One part's Season timing: the `aSeason` vertex attribute (vec3: x, y, z) with names.
 * Wood has the tree's shift and zero ranks.
 */
export interface PartSeason {
  /** Timing shift (Season units) from the Seed: tree shift + per-leaf jitter, within ± `variation.season`. */
  shift: number;
  /** 0..1: the leaf shows while leaf coverage > this. */
  coverageRank: number;
  /**
   * 0..1, leaves only: the leaf's flower rank, which an Impostor tints by (a far Plant takes its flower
   * colour as its Flowers open; ADR 0026). 0 on wood, Fruit and Flowers.
   */
  flowerRank: number;
}

/** The {@link PartSeason} of vertex `vertex` in `aSeason` attribute data (3 floats per vertex). */
export function partSeasonAt(aSeason: ArrayLike<number>, vertex: number): PartSeason {
  return { shift: aSeason[vertex * 3]!, coverageRank: aSeason[vertex * 3 + 1]!, flowerRank: aSeason[vertex * 3 + 2]! };
}

/**
 * A Seed's Season timing shift for the whole tree: within ± half of `variation.season`.
 * Per-leaf jitter ({@link leafSeasonAttribute}) takes the other half, so a leaf stays within the range.
 */
export function seasonShift(seed: number, variation: Pick<VariationDefinition, 'season'>): number {
  return (seedRandom(seed, 'season') * 2 - 1) * (variation.season / 2);
}

/** The Season timing (`aSeason` attribute) of one leaf; see {@link PartSeason}. */
export function leafSeasonAttribute(
  seed: number,
  variation: Pick<VariationDefinition, 'season'>,
  leafId: string,
): PartSeason {
  const jitter = (seedRandom(seed, `${leafId}#season`) * 2 - 1) * (variation.season / 2);
  return {
    shift: seasonShift(seed, variation) + jitter,
    coverageRank: seedRandom(seed, `${leafId}#coverage`),
    // Kept under its old key (once the blossom rank), so leaves are unchanged.
    flowerRank: seedRandom(seed, `${leafId}#blossom`),
  };
}

/** The Season timing (`aSeason` attribute) of one Fruit: like a leaf's, with the Fruit's rank as `coverageRank`. */
export function fruitSeasonAttribute(
  seed: number,
  variation: Pick<VariationDefinition, 'season'>,
  fruitId: string,
): PartSeason {
  const jitter = (seedRandom(seed, `fruit/${fruitId}#season`) * 2 - 1) * (variation.season / 2);
  return { shift: seasonShift(seed, variation) + jitter, coverageRank: seedRandom(seed, `fruit/${fruitId}#rank`), flowerRank: 0 };
}

/** The Season timing (`aSeason` attribute) of one Flower: like a Fruit's, with the Flower's rank as `coverageRank`. */
export function flowerSeasonAttribute(
  seed: number,
  variation: Pick<VariationDefinition, 'season'>,
  flowerId: string,
): PartSeason {
  const jitter = (seedRandom(seed, `flower/${flowerId}#season`) * 2 - 1) * (variation.season / 2);
  return { shift: seasonShift(seed, variation) + jitter, coverageRank: seedRandom(seed, `flower/${flowerId}#rank`), flowerRank: 0 };
}

/** `aSeason` for wood vertices: the tree's timing shift, no ranks. */
export function woodSeasonAttribute(seed: number, variation: Pick<VariationDefinition, 'season'>): PartSeason {
  return { shift: seasonShift(seed, variation), coverageRank: 0, flowerRank: 0 };
}

/** One leaf at one Season. */
export interface LeafSeasonState {
  /** False when the leaf has fallen (or not yet grown). */
  visible: boolean;
  /** Linear RGB before the Seed's per-leaf tint (vertex colour) is multiplied in. */
  color: RGB;
}

/**
 * Evaluates one leaf from its Season timing (`aSeason` attribute, see {@link partSeasonAt}): the
 * exact CPU twin of the leaf shader (see `createSeasonNodes`). Use it to bake a tree at a Season.
 */
export function leafSeason(profile: SeasonProfileDefinition, season: number, part: PartSeason): LeafSeasonState {
  const state = evaluateSeason(profile, season, part.shift);
  return { visible: state.leafCoverage > part.coverageRank, color: state.leafColor };
}

/** A leaf's flower tint at one Season: what a far Plant (its Impostor) shows for the leaf. */
export interface LeafFlowerState {
  /** True once the flower amount is above the leaf's flower rank (in rank order as the Plant's Flowers open). */
  open: boolean;
  /** The flower colour (linear RGB), what an open leaf texel is tinted with. */
  color: RGB;
}

/**
 * Evaluates one leaf's flower tint from its Season timing (see {@link partSeasonAt}): the CPU twin of the
 * Impostor's flower tint (`leafFlowerNode`, ADR 0026). Impostors bake no flower geometry; instead a leaf texel
 * shows the flower colour while the flower amount is above its flower rank, so the share of a far Plant that
 * takes the flower colour follows the flower amount.
 */
export function leafFlower(profile: SeasonProfileDefinition, season: number, part: PartSeason): LeafFlowerState {
  const state = evaluateSeason(profile, season, part.shift);
  return { open: state.flowers > part.flowerRank, color: state.flowerColor };
}

/** One Fruit at one Season. */
export interface FruitSeasonState {
  /** False when the Fruit has not set yet or has dropped (the Fruit amount is not above its rank). */
  visible: boolean;
  /** Size of the Fruit relative to full size (0 when not visible): it swells with the Fruit amount. */
  scale: number;
  /** Linear RGB before the Seed's per-Fruit tint (vertex colour) is multiplied in. */
  color: RGB;
}

/**
 * Evaluates one Fruit from its Season timing (`aSeason` of the fruit mesh: shift, the Fruit's
 * rank as `coverageRank`): the exact CPU twin of the Fruit shader (see `createFruitSeasonNodes`).
 * A Fruit shows while the Fruit amount is above its rank, scaled about its attachment point by the amount.
 */
export function fruitSeason(profile: SeasonProfileDefinition, season: number, part: PartSeason): FruitSeasonState {
  const state = evaluateSeason(profile, season, part.shift);
  const visible = state.fruit > part.coverageRank;
  return { visible, scale: visible ? state.fruit : 0, color: state.fruitColor };
}

/** One Flower at one Season. */
export interface FlowerSeasonState {
  /** False when the Flower has not opened yet or has dropped (the flower amount is not above its rank). */
  visible: boolean;
  /** Size of the Flower relative to full size (0 when not visible): it opens with the flower amount. */
  scale: number;
  /** Linear RGB before the Seed's per-Flower tint (vertex colour) is multiplied in. */
  color: RGB;
}

/**
 * Evaluates one Flower from its Season timing (`aSeason` of the flowers mesh: shift, the Flower's rank as
 * `coverageRank`): the exact CPU twin of the Flower shader (see `createFlowerSeasonNodes`). A Flower shows
 * while the flower amount is above its rank (so Flowers open and drop in rank order), scaled about its
 * attachment point by the amount.
 */
export function flowerSeason(profile: SeasonProfileDefinition, season: number, part: PartSeason): FlowerSeasonState {
  const state = evaluateSeason(profile, season, part.shift);
  const visible = state.flowers > part.coverageRank;
  return { visible, scale: visible ? state.flowers : 0, color: state.flowerColor };
}
