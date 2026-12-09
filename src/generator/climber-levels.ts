// A standalone Climber's Detail Levels (ADR 0032): the Light level of its own routing, and where each
// Strand lies in a level's meshes so the level can be picked per Strand.
import type { ClimberDefinition } from '../definition';
import { seedRandom } from '../random';
import { COARSE_SIDES } from './fruit';
import type { HabitSkeleton } from './habit';
import type { ClimberSkeleton, PlantData } from './types';

/** A Plant's meshes, by name (as on `Plant`). */
export type PlantPart = 'wood' | 'leaves' | 'fruit' | 'flowers';

/** A run of a mesh's index buffer: `count` indices from `start`. */
export interface IndexRange {
  start: number;
  count: number;
}

/**
 * Where every Strand of a Climber lies in each of its meshes: per part, one list of index ranges per
 * Strand (parallel to the skeleton's `strands`). Together a part's ranges cover its index buffer once.
 */
export type StrandChunks = Record<PlantPart, IndexRange[][]>;

/** One Detail Level of a standalone Climber: its Plant data and its Strand chunks. */
export interface ClimberLevel {
  data: PlantData<ClimberSkeleton>;
  chunks: StrandChunks;
}

/** A standalone Climber's Full level and (made on demand) its Light level, from one routing. */
export interface ClimberLevels {
  full: ClimberLevel;
  light: () => ClimberLevel;
}

/** Fewest sides around a Light Strand (a triangle). */
const MIN_SIDES = 3;
/** The share of the Full Climber's Fruit and Flowers the Light level keeps (each by its own stable random number). */
const LIGHT_SHARE = 0.5;

/**
 * The Light level of a Climber (ADR 0032), on the same routing: every Strand with half its sides (at
 * least 3); half its leaves, larger to keep the leaf area (on each Strand leaves 0, 3, 4, 7, 8, …, so
 * the kept ones still alternate sides); about half its Fruit and Flowers (a stable pick per part, as a
 * Forest's Light level), drawn coarse. Growth, Wind and Season of every kept part are those of Full.
 * Also gives the Definition the Light meshes are drawn from (coarse Fruit). Pure; never mutates its input.
 */
export function lightClimberSkeleton(built: HabitSkeleton, definition: ClimberDefinition, seed: number): { built: HabitSkeleton; definition: ClimberDefinition } {
  const skeleton = built.skeleton as ClimberSkeleton;
  const keepLeaf = skeleton.leaves.map((leaf) => leaf.index % 4 === 0 || leaf.index % 4 === 3);
  const kept = keepLeaf.filter(Boolean).length;
  const grow = kept > 0 ? Math.sqrt(skeleton.leaves.length / kept) : 1;
  const keepFruit = skeleton.fruit.map((f) => seedRandom(seed, `light/fruit/${f.id}`) < LIGHT_SHARE);
  const keepFlower = skeleton.flowers.map((f) => seedRandom(seed, `light/flower/${f.id}`) < LIGHT_SHARE);
  const pick = <T>(items: readonly T[], keep: boolean[]) => items.filter((_, i) => keep[i]);

  const light: ClimberSkeleton = {
    ...skeleton,
    leaves: pick(skeleton.leaves, keepLeaf).map((leaf) => ({ ...leaf, size: leaf.size * grow })),
    fruit: pick(skeleton.fruit, keepFruit),
    flowers: pick(skeleton.flowers, keepFlower),
  };
  const { fruit } = definition;
  return {
    built: {
      ...built,
      skeleton: light,
      growth: {
        ...built.growth,
        leaves: pick(built.growth.leaves, keepLeaf),
        fruit: pick(built.growth.fruit, keepFruit),
        flowers: pick(built.growth.flowers, keepFlower),
      },
      wood: built.wood.map((part) => ({ ...part, sides: Math.max(MIN_SIDES, Math.round(part.sides / 2)) })),
      leafGrowth: pick(built.leafGrowth, keepLeaf),
      leafSway: pick(built.leafSway, keepLeaf),
      ...(built.leafCling && { leafCling: pick(built.leafCling, keepLeaf) }),
      fruitSway: pick(built.fruitSway, keepFruit),
      flowerSway: pick(built.flowerSway, keepFlower),
    },
    definition: fruit ? { ...definition, fruit: { ...fruit, sides: Math.min(Math.max(MIN_SIDES, Math.round((fruit.sides ?? 2 * COARSE_SIDES) / 2)), COARSE_SIDES) } } : definition,
  };
}

/**
 * The Strand chunks of a Climber's meshes. The wood is one part per Strand (`woodIndices` in `built.wood`
 * order; a leaf-stalk Twiner's hooks go with the Strand they grow on); leaves, Fruit and Flowers are one fixed-size piece each, in skeleton order, on the Strand their
 * `branch` names (one that names no Strand counts as the first Strand's).
 */
export function strandChunks(built: HabitSkeleton, woodIndices: readonly number[], data: PlantData): StrandChunks {
  const skeleton = built.skeleton as ClimberSkeleton;
  const strandOf = new Map(skeleton.strands.map((s, i) => [s.id, i]));
  const chunks = (owners: readonly number[], sizes: (i: number) => number): IndexRange[][] => {
    const out: IndexRange[][] = skeleton.strands.map(() => []);
    let start = 0;
    owners.forEach((strand, i) => {
      const count = sizes(i);
      const ranges = out[strand]!;
      const last = ranges[ranges.length - 1];
      if (last && last.start + last.count === start) last.count += count;
      else if (count > 0) ranges.push({ start, count });
      start += count;
    });
    return out;
  };
  const pieces = (items: readonly { branch: string }[], indices: number) => {
    const each = items.length > 0 ? indices / items.length : 0;
    return chunks(
      items.map((item) => strandOf.get(item.branch) ?? 0),
      () => each,
    );
  };
  return {
    wood: chunks(
      built.wood.map((part) => ('strand' in part ? (strandOf.get(part.strand.id) ?? strandOf.get(part.strand.parent ?? '') ?? 0) : 0)),
      (i) => woodIndices[i]!,
    ),
    leaves: pieces(skeleton.leaves, data.leaves.indices.length),
    fruit: pieces(skeleton.fruit, data.fruit.indices.length),
    flowers: pieces(skeleton.flowers, data.flowers.indices.length),
  };
}
