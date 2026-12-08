import type { Habit, PlantDefinition } from '../definition';
import { hashBytes, seedRandom } from '../random';
import { woodSeasonAttribute } from '../season/profile';
import { crownVolume } from './crown';
import { flowerGeometry } from './flowers';
import { fruitGeometry } from './fruit';
import { leafGrowth } from './growth';
import type { HabitSkeleton, SkeletonBuilder } from './habit';
import { shapedLeafGeometry } from './leaf-shapes';
import { mergeBuffers, sweepBranch } from './mesh';
import { bakeOcclusion } from './occlusion';
import { buildShrubSkeleton } from './shrub';
import { buildTreeSkeleton } from './tree';
import { branchSway, writeTrunkSway } from './wind';
import type { GeometryBuffers, PlantData, PlantSkeleton } from './types';

export { growthTiming } from './growth';
export { generateLightTree, lightDefinition } from './light';
export { crownDistance, crownNormal, type CrownVolume } from './crown';
export type { HabitSkeleton, SkeletonBuilder, WoodPart } from './habit';
export type { GrowthTiming, GrowthWindow, LeafGrowth, GeometryBuffers, PlantAttributes, VertexAttribute, SkeletonBranch, SkeletonFlower, SkeletonFruit, SkeletonRoot, SkeletonLeaf, SkeletonPoint, PlantData, PlantSkeleton, ShrubSkeleton, TreeSkeleton, Vec3 } from './types';

/** The skeleton builder of each Habit (the Generator front end); every one feeds the same back end. */
const SKELETON_BUILDERS: { [H in Habit]: SkeletonBuilder<Extract<PlantDefinition, { habit: H }>> } = {
  tree: buildTreeSkeleton,
  shrub: buildShrubSkeleton,
};

/**
 * The Generator: a pure function from a (parsed) Plant Definition and a Seed to Plant data.
 * No three.js, no GPU, no globals; runs in Node. Same input, same output, on every machine.
 *
 * The Definition's Habit picks the skeleton builder that grows the shape (ADR 0035); the shared back end
 * then makes the meshes and their attributes from it, the same for every Habit.
 */
export function generatePlant(definition: PlantDefinition, seed: number): PlantData {
  const build = SKELETON_BUILDERS[definition.habit] as SkeletonBuilder<PlantDefinition>;
  return meshPlant(definition, seed, build(definition, seed));
}

/**
 * The shared back end: sweeps the wood, draws leaves, Fruit and Flowers with their Growth, Season and Wind
 * attributes, and adds Trunk sway, the Crown Volume and Structural Occlusion. Only the look of
 * `definition` (outside its Habit Block) is read here.
 */
function meshPlant(definition: PlantDefinition, seed: number, { skeleton, growth, wood: parts, levels, swayingStems }: HabitSkeleton): PlantData {
  const { branches, leaves, fruit, flowers } = skeleton;
  const sway = branchSway(branches, levels, swayingStems);
  const woodSeason = woodSeasonAttribute(seed, definition.variation);
  // Only branches sway; a part without an entry (a Root) gets no branch sway and no flutter.
  const wood = mergeBuffers(parts.map(({ part, sides, growth: window, stem }) => sweepBranch(part, sides, seedRandom(seed, part.path), woodSeason, window, sway.get(part.path), stem)));
  const leafBuffers = shapedLeafGeometry(leaves, definition.leaves, levels + 1, seed, definition.variation, leafGrowth(leaves, growth.leaves, branches, growth.branches), sway);
  const fruitBuffers = fruitGeometry(fruit, definition.fruit ?? { type: 'round' }, levels + 2, seed, definition.variation, growth.fruit, sway);
  const flowerBuffers = flowerGeometry(flowers, definition.flowers?.type ?? 'blossom', levels + 3, seed, definition.variation, growth.flowers, sway);
  const height = trunkHeight(skeleton);
  for (const buffers of [wood, leafBuffers, fruitBuffers, flowerBuffers]) writeTrunkSway(buffers, height);
  // The Crown Volume sits next to the geometry, not in it: the buffers and their hash are unchanged.
  const crown = crownVolume(leafBuffers.positions, branches);
  // Structural Occlusion (ADR 0008): only with `materials.occlusion`, so without it the buffers are as before.
  if (definition.materials.occlusion) bakeOcclusion([wood, leafBuffers, fruitBuffers, flowerBuffers], leafBuffers, crown);
  return { seed, skeleton, wood, leaves: leafBuffers, fruit: fruitBuffers, flowers: flowerBuffers, growth, crown };
}

/**
 * Height of the tallest (possibly Sculpted) Stem: the scale of a tree's Wind sway. For an upright
 * trunk that is its tip. A Cut may remove every Stem (an empty tree, nothing sways); it is then 1.
 */
export function trunkHeight(skeleton: Pick<PlantSkeleton, 'branches'>): number {
  const stems = skeleton.branches.filter((b) => b.parent === null);
  if (stems.length === 0) return 1;
  return Math.max(...stems.flatMap((stem) => stem.points.map((p) => p.position[1])));
}

/** Stable 32-bit hash (hex) of the generated geometry buffers, for determinism checks. */
export function hashGeometry(geometry: GeometryBuffers): string {
  return hex(hashBuffers(geometry));
}

/** Stable hash of a Plant's generated geometry (wood, leaves and, if any, Fruit and Flowers). */
export function hashPlantData(data: PlantData): string {
  let h = hashBuffers(data.leaves, hashBuffers(data.wood));
  // A Plant without Fruit or Flowers hashes as before those parts existed.
  if (data.fruit.positions.length > 0) h = hashBuffers(data.fruit, h);
  if (data.flowers.positions.length > 0) h = hashBuffers(data.flowers, h);
  return hex(h);
}

function hashBuffers(geometry: GeometryBuffers, h?: number): number {
  const arrays = [geometry.positions, geometry.normals, geometry.uvs, geometry.colors, geometry.indices];
  for (const name of Object.keys(geometry.attributes).sort()) {
    arrays.push(geometry.attributes[name]!.array);
  }
  for (const array of arrays) {
    if (array) h = hashBytes(new Uint8Array(array.buffer, array.byteOffset, array.byteLength), h);
  }
  return h!;
}

const hex = (h: number) => h.toString(16).padStart(8, '0');
