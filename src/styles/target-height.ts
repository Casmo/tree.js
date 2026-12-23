// Target Height (ADR 0028, superseding ADR 0013): an opt-in option of `Style.apply` that scales a Plant
// uniformly (trunk or Stem length and radius, leaf size, Flowers, Fruit and Ground Tint together; branch and Root fields
// are fractions of their parent, so they follow), either by a plain scale or so that its fully grown height maps
// linearly from the catalogue's real heights into a height range, keeping the order between Species. Only the
// overall size changes, never the shape, and the scaled lengths are written into the Definition.
import { parseDefinition } from '../definition/parse';
import type { PlantDefinition } from '../definition/types';
import { generatePlant } from '../generator';
import { DEFAULT_STRAND_TWISTS, MAX_STRAND_TWISTS, MIN_STRAND_TWISTS } from '../generator/strand-twist';

/**
 * Target Height (GLOSSARY.md): the size `Style.apply` draws a Plant at, instead of its real size.
 * - `[min, max]` (metres): the catalogue's real Tree heights (lowest to tallest Species) map linearly into the range,
 *   inset by a tenth of its width at each end so that every Seed stays inside it (`[2, 4]` lands the catalogue
 *   in 2.2-3.8 m). Clamped, so it keeps the order between Trees for any height, also outside the catalogue.
 *   A Shrub or a Climber is scaled by the lowest Tree's factor, so it keeps its size next to the Trees.
 * - `{ scale }`: every length is multiplied by `scale` (> 0).
 */
export type TargetHeight = readonly [min: number, max: number] | { readonly scale: number };

/**
 * Real heights (metres, see {@link plantHeight}) of the lowest and the tallest Species in the catalogue
 * (juniper and redwood, with their Tip Branches), drawn in Painterly. A test keeps them in step with the Species.
 */
export const CATALOGUE_HEIGHTS = { min: 5.45, max: 16.22 } as const;

/**
 * The share of a height range's width left free at each end: a Seed varies a tree's height by up to about
 * ±7 % around its mean, so every Seed of every Species stays inside the range.
 */
const RANGE_INSET = 0.1;

/** Seeds whose mean height is a Plant's height. */
const SEEDS = [1, 2, 3];

/** Heights already measured, by Definition (JSON): `Style.apply` runs again on every React render. */
const measured = new Map<string, number>();
const MEASURED_MAX = 64;

/** Mean height (metres) of the fully grown Plant (top of its wood, leaves and Fruit) over a few Seeds. */
function plantHeight(definition: PlantDefinition): number {
  const key = JSON.stringify(definition);
  const known = measured.get(key);
  if (known !== undefined) return known;
  const height = measureHeight(definition);
  if (measured.size >= MEASURED_MAX) measured.delete(measured.keys().next().value!);
  measured.set(key, height);
  return height;
}

function measureHeight(definition: PlantDefinition): number {
  let sum = 0;
  for (const seed of SEEDS) {
    const data = generatePlant(definition, seed);
    let top = 0;
    for (const { positions } of [data.wood, data.leaves, data.fruit]) for (let i = 1; i < positions.length; i += 3) top = Math.max(top, positions[i]!);
    sum += top;
  }
  return sum / SEEDS.length;
}

/**
 * The height a Plant of real `height` is drawn at for a height range: linear from the catalogue's range into
 * the inset range, clamped. Monotonic for any height (a taller Plant never ends lower).
 */
function rangedHeight(height: number, [min, max]: readonly [number, number]): number {
  const inset = (max - min) * RANGE_INSET;
  const [low, high] = [min + inset, max - inset];
  const t = Math.min(1, Math.max(0, (height - CATALOGUE_HEIGHTS.min) / (CATALOGUE_HEIGHTS.max - CATALOGUE_HEIGHTS.min)));
  return low + t * (high - low);
}

/** A Habit Block with its lengths in metres scaled by `factor`: a Tree's trunk, a Shrub's Stems and clump, a Climber's Reach and Strands (and a Twiner's Pitch). */
function scaleBlock(definition: PlantDefinition, factor: number): Partial<PlantDefinition> {
  if (definition.habit === 'climber') {
    const { climber } = definition;
    const [min, max] = climber.reach;
    // A Twiner's Pitch is its own length; its Max Support is measured against the Host, which keeps its size.
    const twining = climber.twining && { twining: { ...climber.twining, pitch: climber.twining.pitch * factor } };
    // Its Twist keeps its curls in proportion: as many per Strand at any scale (Twists count per metre).
    const twists = (climber.twist ?? 0) > 0 && { twists: Math.min(Math.max((climber.twists ?? DEFAULT_STRAND_TWISTS) / factor, MIN_STRAND_TWISTS), MAX_STRAND_TWISTS) };
    return {
      climber: { ...climber, reach: [min * factor, max * factor], radius: climber.radius * factor, sideSpacing: climber.sideSpacing * factor, leafSpacing: climber.leafSpacing * factor, ...twining, ...twists },
    };
  }
  if (definition.habit === 'shrub') {
    const { stems } = definition.shrub;
    return { shrub: { ...definition.shrub, stems: { ...stems, length: stems.length * factor, radius: stems.radius * factor, clumpRadius: stems.clumpRadius * factor } } };
  }
  const { trunk, crownOutline } = definition.tree;
  return {
    tree: {
      ...definition.tree,
      trunk: { ...trunk, length: trunk.length * factor, radius: trunk.radius * factor },
      ...(crownOutline && { crownOutline: { ...crownOutline, height: crownOutline.height * factor, radius: crownOutline.radius * factor } }),
    },
  };
}

/**
 * Scales a Plant uniformly by `factor`: every length in metres (a Tree's trunk, a Shrub's Stems and clump, leaf,
 * Flower and Fruit size, Ground Tint); every other length is a fraction of one. Pure. A Climber's Reach, Strand radius
 * and spacings scale too, and its Flower and Fruit counts per metre inversely (ADR 0028).
 */
function scaleDefinition(definition: PlantDefinition, factor: number): PlantDefinition {
  const { leaves, flowers, fruit, materials } = definition;
  const { groundTint } = materials.bark;
  // A Climber counts its Flowers and Fruit per metre of Strand: as many per Strand at any scale.
  const perMetre = definition.habit === 'climber' ? 1 / factor : 1;
  return parseDefinition({
    ...definition,
    ...scaleBlock(definition, factor),
    leaves: { ...leaves, size: leaves.size * factor },
    ...(flowers && { flowers: { ...flowers, size: flowers.size * factor, count: flowers.count * perMetre } }),
    ...(fruit && { fruit: { ...fruit, size: fruit.size * factor, count: fruit.count * perMetre } }),
    materials: { ...materials, bark: { ...materials.bark, ...(groundTint && { groundTint: { ...groundTint, height: groundTint.height * factor } }) } },
  });
}

/**
 * Draws `definition` at a Target Height: the uniform scale it asks for, written into the lengths. Pure.
 * Throws a RangeError for a Target Height that is neither a range `[min, max]` with 0 < min <= max nor a scale > 0.
 */
export function applyTargetHeight(definition: PlantDefinition, targetHeight: TargetHeight): PlantDefinition {
  if (Array.isArray(targetHeight)) {
    const [min, max] = targetHeight as readonly number[];
    if (targetHeight.length !== 2 || !(Number.isFinite(min) && Number.isFinite(max) && min! > 0 && max! >= min!)) {
      throw new RangeError(`Invalid Target Height: a height range is [min, max] with 0 < min <= max, got ${JSON.stringify(targetHeight)}`);
    }
    // The catalogue's heights are the Trees'. A Shrub or a Climber takes the factor of the lowest Tree, so it keeps
    // its size next to the Trees in the range (a 1.5 m rose is never drawn as tall as a tree).
    if (definition.habit !== 'tree') return scaleDefinition(definition, rangedHeight(CATALOGUE_HEIGHTS.min, [min!, max!]) / CATALOGUE_HEIGHTS.min);
    const height = plantHeight(definition);
    return scaleDefinition(definition, rangedHeight(height, [min!, max!]) / height);
  }
  const { scale } = (targetHeight ?? {}) as { scale?: unknown };
  if (typeof scale !== 'number' || !Number.isFinite(scale) || scale <= 0) {
    throw new RangeError(`Invalid Target Height: give a height range [min, max] or { scale } with scale > 0, got ${JSON.stringify(targetHeight)}`);
  }
  return scale === 1 ? definition : scaleDefinition(definition, scale);
}
