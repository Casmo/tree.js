import type { ClimberDefinition, Habit, PlantDefinition } from '../definition';
import { hashBytes, seedRandom } from '../random';
import { woodSeasonAttribute } from '../season/profile';
import { buildClimberSkeleton } from './climber';
import { dressedLightSkeleton, dropStrandSegments, lightClimberSkeleton, strandChunks, type ClimberLevels } from './climber-levels';
import { shadeBoughs } from './bough-shading';
import { crownVolume } from './crown';
import { flowerGeometry } from './flowers';
import { fruitGeometry } from './fruit';
import type { GrowContext, HabitSkeleton, SkeletonBuilder, WoodPart } from './habit';
import { shapedLeafGeometry } from './leaf-shapes';
import { mergeBuffers, sweepBranch } from './mesh';
import { bakeOcclusion } from './occlusion';
import { sweepStrand } from './strand-mesh';
import { buildShrubSkeleton } from './shrub';
import { buildTreeSkeleton } from './tree';
import { writeTrunkSway } from './wind';
import type { ClimberSkeleton, GeometryBuffers, PlantData, SkeletonOf } from './types';
import type { PartSeason } from '../season/profile';

export { growthTiming } from './growth';
export type { ClimberLevel, ClimberLevels, IndexRange, PlantPart, StrandChunks } from './climber-levels';
export { generateLightPlant, lightDefinition } from './light';
export { leafColorRange } from './bough-shading';
export { crownDistance, crownNormal, type CrownVolume } from './crown';
export { trunkHeight } from './tree';
export { GROUND, type ClearZone, type HostPoint, type HostSurface, type RideSample, type SurfaceHit } from './host-surface';
export { CLIMBER_MODES, type Box, type ClimberMode, type HostChange, type Replay, type Routing } from './strands';
export { buildClimber, climberSteps, type ClimberBuild, type ClimberJob } from './reroute';
export type { BranchWood, GrowContext, HabitSkeleton, SkeletonBuilder, StrandWood, WoodPart } from './habit';
export type { ClimberSkeleton, ClimberStrand, GrowthTiming, GrowthWindow, LeafGrowth, GeometryBuffers, PlantAttributes, VertexAttribute, SkeletonBranch, SkeletonFlower, SkeletonFruit, SkeletonRoot, SkeletonLeaf, SkeletonPoint, PlantData, PlantSkeleton, ShrubSkeleton, SkeletonHook, SkeletonOf, StrandNode, TreeSkeleton, TwinedSupport, TwineState, Vec3 } from './types';
/** The skeleton builder of each Habit (the Generator front end); every one feeds the same back end. */
const SKELETON_BUILDERS: { [H in Habit]: SkeletonBuilder<Extract<PlantDefinition, { habit: H }>> } = {
  tree: buildTreeSkeleton,
  climber: buildClimberSkeleton,
  shrub: buildShrubSkeleton,
};

/**
 * The Generator: a pure function from a (parsed) Plant Definition and a Seed to Plant data.
 * No three.js, no GPU, no globals; runs in Node. Same input, same output, on every machine.
 *
 * The Definition's Habit picks the skeleton builder that grows the shape (ADR 0035); the shared back end
 * then makes the meshes and their attributes from it, the same for every Habit.
 */
export function generatePlant<D extends PlantDefinition>(definition: D, seed: number, context: GrowContext = {}): PlantData<SkeletonOf<D>> {
  const build = SKELETON_BUILDERS[definition.habit] as SkeletonBuilder<PlantDefinition>;
  return meshPlant(definition, seed, build(definition, seed, context)) as PlantData<SkeletonOf<D>>;
}

/**
 * A standalone Climber's two Detail Levels (ADR 0032), routed once: `full` is exactly what
 * {@link generatePlant} gives for the same input, and `light()` makes the Light level of the same routing
 * (see {@link lightClimberSkeleton}). Each level says where every Strand lies in its meshes, so the level
 * can be picked per Strand.
 */
export function generateClimberLevels(definition: ClimberDefinition, seed: number, context: GrowContext = {}): ClimberLevels {
  return meshClimberLevels(definition, seed, buildClimberSkeleton(definition, seed, context));
}

/** @internal A built Climber skeleton meshed as its two Detail Levels (see {@link generateClimberLevels}). */
export function meshClimberLevels(definition: ClimberDefinition, seed: number, built: HabitSkeleton): ClimberLevels {
  const full = meshPlantParts(definition, seed, built);
  return {
    full: { data: full.data as PlantData<ClimberSkeleton>, chunks: strandChunks(built, full.woodIndices, full.data) },
    light: () => {
      const { built: light, definition: look } = lightClimberSkeleton(built, definition, seed);
      const parts = meshPlantParts(look, seed, light, true);
      return { data: parts.data as PlantData<ClimberSkeleton>, chunks: strandChunks(light, parts.woodIndices, parts.data) };
    },
  };
}

/**
 * A Dressed Variant's Climber (ADR 0032), routed once over its Variant (`context.host`): `full` is exactly what
 * {@link generatePlant} gives for the same input, and `light(keptLevels)` its Light level on the same routing
 * (see `dressedLightSkeleton`), for a Variant whose Light level keeps `keptLevels` branch levels: the
 * Strand segments, leaves, Fruit and Flowers clinging to deeper wood are left out, free parts stay.
 */
export function generateDressedClimber(
  definition: ClimberDefinition,
  seed: number,
  context: GrowContext = {},
): { full: PlantData<ClimberSkeleton>; light: (keptLevels: number) => PlantData<ClimberSkeleton> } {
  const built = buildClimberSkeleton(definition, seed, context);
  return {
    full: meshPlant(definition, seed, built) as PlantData<ClimberSkeleton>,
    light: (keptLevels) => {
      const { built: light, definition: look } = dressedLightSkeleton(built, definition, seed, keptLevels);
      const { data, woodIndices } = meshPlantParts(look, seed, light, true);
      const wood = { ...data.wood, indices: dropStrandSegments(light, woodIndices, data.wood.indices, keptLevels) };
      return { ...data, wood } as PlantData<ClimberSkeleton>;
    },
  };
}

/**
 * The shared back end: sweeps the wood, draws leaves, Fruit and Flowers with their Growth, Season and Wind
 * attributes, and adds Trunk sway, the Crown Volume and Structural Occlusion. Only the look of
 * `definition` (outside its Habit Block) is read here.
 */
function meshPlant(definition: PlantDefinition, seed: number, built: HabitSkeleton): PlantData {
  return meshPlantParts(definition, seed, built).data;
}

/**
 * {@link meshPlant}, also saying how many indices each wood part (in `built.wood` order) has in the wood
 * mesh. `coarseFlowers` draws the Flowers coarser (a Light Detail Level).
 */
function meshPlantParts(definition: PlantDefinition, seed: number, built: HabitSkeleton, coarseFlowers = false): { data: PlantData; woodIndices: number[] } {
  const { skeleton, growth, levels } = built;
  const { leaves, fruit, flowers } = skeleton;
  const woodSeason = woodSeasonAttribute(seed, definition.variation);
  const woodParts = built.wood.map((part) => sweepWood(part, seed, woodSeason));
  const wood = mergeBuffers(woodParts);
  const leafBuffers = shapedLeafGeometry(leaves, definition.leaves, levels + 1, seed, definition.variation, built.leafGrowth, built.leafSway, built.leafCling);
  const fruitBuffers = fruitGeometry(fruit, definition.fruit ?? { type: 'round' }, levels + 2, seed, definition.variation, growth.fruit, built.fruitSway);
  const flowerBuffers = flowerGeometry(flowers, definition.flowers?.type ?? 'blossom', levels + 3, seed, definition.variation, growth.flowers, built.flowerSway, coarseFlowers || definition.flowers?.coarse === true);
  if (built.wind.trunk) for (const buffers of [wood, leafBuffers, fruitBuffers, flowerBuffers]) writeTrunkSway(buffers, built.wind.height);
  // Bough Shading (ADR 0040): only with `materials.leaf.boughShading`.
  shadeBoughs(leafBuffers, leaves, definition, seed);
  // The Crown Volume sits next to the geometry, not in it: the buffers and their hash are unchanged.
  const crown = crownVolume(leafBuffers.positions, skeleton.habit === 'climber' ? [] : skeleton.branches);
  // Structural Occlusion (ADR 0008): only with `materials.occlusion`, so without it the buffers are as before.
  if (definition.materials.occlusion) bakeOcclusion([wood, leafBuffers, fruitBuffers, flowerBuffers], leafBuffers, crown);
  const data = { seed, skeleton, wood, leaves: leafBuffers, fruit: fruitBuffers, flowers: flowerBuffers, growth, crown, windHeight: built.wind.height };
  return { data, woodIndices: woodParts.map((part) => part.indices.length) };
}

/** One woody part's mesh: a branch or Root swept as one part, or a Strand segment by segment. */
function sweepWood(part: WoodPart, seed: number, season: PartSeason): GeometryBuffers {
  if ('strand' in part) return sweepStrand(part, seedRandom(seed, `strand/${part.strand.id}`), season);
  return sweepBranch(part.part, part.sides, seedRandom(seed, part.part.path), season, part.growth, part.sway, part.stem);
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
