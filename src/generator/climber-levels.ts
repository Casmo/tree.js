// A standalone Climber's Detail Levels (ADR 0032): the Light level of its own routing, and where each
// Strand lies in a level's meshes so the level can be picked per Strand.
import type { ClimberDefinition } from '../definition';
import { seedRandom } from '../random';
import { COARSE_SIDES } from './fruit';
import type { HabitSkeleton } from './habit';
import type { RideSample } from './host-surface';
import type { ClimberSkeleton, PlantData } from './types';
import type { PartSway } from './wind';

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

/** Whether a part sitting at `sway` (0 = clinging) with `ride` clings to wood a Light level of its Host keeps only `keptLevels` branch levels of. */
const onDroppedWood = (sway: number, ride: RideSample | null | undefined, keptLevels: number) => sway === 0 && ride?.level !== undefined && ride.level > keptLevels;

/**
 * The Light level of a Dressed Variant's Climber (ADR 0032), on the same routing: {@link lightClimberSkeleton}
 * (fewer sides, half the leaves made larger, about half the Fruit and Flowers), without the leaves, Fruit and
 * Flowers that cling to wood the Variant's Light level drops (branch levels deeper than `keptLevels`); free
 * (hanging) parts stay. The wood segments on dropped wood are left out of the mesh by {@link dropStrandSegments}.
 */
export function dressedLightSkeleton(built: HabitSkeleton, definition: ClimberDefinition, seed: number, keptLevels: number): { built: HabitSkeleton; definition: ClimberDefinition } {
  const light = lightClimberSkeleton(built, definition, seed);
  const b = light.built;
  const skeleton = b.skeleton as ClimberSkeleton;
  const keep = (sways: readonly PartSway[]) => sways.map((s) => !onDroppedWood(s.base, s.ride, keptLevels));
  const keepLeaf = keep(b.leafSway);
  const keepFruit = keep(b.fruitSway);
  const keepFlower = keep(b.flowerSway);
  const pick = <T>(items: readonly T[], kept: boolean[]) => items.filter((_, i) => kept[i]);
  return {
    built: {
      ...b,
      skeleton: { ...skeleton, leaves: pick(skeleton.leaves, keepLeaf), fruit: pick(skeleton.fruit, keepFruit), flowers: pick(skeleton.flowers, keepFlower) },
      growth: { ...b.growth, leaves: pick(b.growth.leaves, keepLeaf), fruit: pick(b.growth.fruit, keepFruit), flowers: pick(b.growth.flowers, keepFlower) },
      leafGrowth: pick(b.leafGrowth, keepLeaf),
      leafSway: pick(b.leafSway, keepLeaf),
      fruitSway: pick(b.fruitSway, keepFruit),
      flowerSway: pick(b.flowerSway, keepFlower),
    },
    definition: light.definition,
  };
}

/**
 * The index buffer of a Climber's wood mesh without the Strand segments whose both ends cling to wood deeper
 * than `keptLevels` (see {@link dressedLightSkeleton}). `woodIndices`: the index count of each `built.wood` part.
 */
export function dropStrandSegments(built: HabitSkeleton, woodIndices: readonly number[], indices: Uint32Array, keptLevels: number): Uint32Array {
  const kept: number[] = [];
  let offset = 0;
  built.wood.forEach((part, p) => {
    const count = woodIndices[p]!;
    if ('strand' in part) {
      const per = part.sides * 6;
      const dropped = (n: number) => onDroppedWood(part.sway[n]!, part.rides?.[n], keptLevels);
      for (let k = 0; k * per < count; k++) {
        if (dropped(k) && dropped(k + 1)) continue;
        for (let i = 0; i < per; i++) kept.push(indices[offset + k * per + i]!);
      }
    } else {
      for (let i = 0; i < count; i++) kept.push(indices[offset + i]!);
    }
    offset += count;
  });
  return new Uint32Array(kept);
}
