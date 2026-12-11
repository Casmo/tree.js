import { parseDefinition, type PlantDefinition, type PlantDefinitionInput } from '../definition';
import { definitionForSeed } from '../season/palette';
import { dressedVariants, keptBranchLevels, routeDressedClimber, withLightLevel } from './dressing';
import { checkedForest, Forest, type ForestDefinition, type ForestOptions, type PreparedVariant } from './Forest';
import { resolveForestLod } from './lod';
import { variantSeed, type ForestPlacement } from './placement';
import { mainThreadGenerator, nextTask, sharedWorkerGenerator, type VariantGenerator } from './variant-generator';
import type { VariantJob } from './variant-work';

export { Forest, ForestPlant, ForestVariant, type ForestDefinition, type ForestOptions, type ForestInstanceState } from './Forest';
export type { ForestPlacement, ForestPlantTraits } from './placement';
export {
  DetailLevel,
  selectDetailLevel,
  type DetailLevelSelection,
  type ForestLodOptions,
  type ForestLodSettings,
  type ForestLodUpdate,
  type ImpostorAtlasOptions,
} from './lod';

/**
 * Places many trees of one Tree Definition cheaply: `variants` Seeds are generated once and each
 * is drawn instanced. Each tree's Variant and small Growth/Season offsets come from a hash of
 * the forest `seed` and the tree's id (or position), so the same seed and placements always give
 * the same forest, and adding or removing a tree never changes the others.
 * Throws `DefinitionError` for an invalid Definition.
 */
export function createForest(
  definition: PlantDefinitionInput | PlantDefinition,
  placements: readonly ForestPlacement[] = [],
  options: ForestOptions = {},
): Forest {
  return new Forest(parseDefinition(definition), placements, options);
}

/** What {@link createForestAsync} takes: {@link ForestOptions}, where to generate, and a signal to give up on it. */
export interface CreateForestAsyncOptions extends ForestOptions {
  /**
   * Generate the Variant trees in tree.js's Forest Variant Worker (default true). False, or where there are no
   * Workers, generates them on the main thread instead, one Variant per frame.
   */
  worker?: boolean;
  /** Aborting it drops the build: the promise rejects with the signal's reason and no Forest is made. */
  signal?: AbortSignal;
}

/**
 * {@link createForest}, with its Variants generated one at a time off the constructor (ADR 0039): their trees (and,
 * with `lod`, their Light levels) in a Web Worker, or on the main thread one Variant per frame where there are no
 * Workers or `worker` is false; a Dressed Variant's Climber is routed on the main thread, one per frame. Then the
 * Forest is made from them, which only builds its materials and meshes. Resolves with the same Forest createForest
 * gives for the same input. Rejects with `DefinitionError` for an invalid Definition, and once `signal` aborts.
 */
export async function createForestAsync(
  definition: PlantDefinitionInput | PlantDefinition,
  placements: readonly ForestPlacement[] = [],
  options: CreateForestAsyncOptions = {},
): Promise<Forest> {
  const generator = options.worker === false ? mainThreadGenerator() : sharedWorkerGenerator();
  return buildForestAsync(parseDefinition(definition), placements, options, generator);
}

/** @internal {@link createForestAsync} on a given {@link VariantGenerator} (tests give their own Worker). */
export async function buildForestAsync(
  definition: PlantDefinition,
  placements: readonly ForestPlacement[],
  options: CreateForestAsyncOptions,
  generator: VariantGenerator,
): Promise<Forest> {
  const signal = options.signal ?? new AbortController().signal;
  signal.throwIfAborted();
  const prepared = await prepareVariants(definition, options, generator, signal);
  await nextTask();
  signal.throwIfAborted();
  return new Forest(definition, placements, options, prepared);
}

/** Every Variant of a Forest, generated as its constructor would: trees by `generator`, Climbers one per frame. */
async function prepareVariants(definition: PlantDefinition, options: ForestOptions, generator: VariantGenerator, signal: AbortSignal): Promise<PreparedVariant[]> {
  const { count, dressing } = checkedForest(definition, options);
  const forest = definition as ForestDefinition;
  // Invalid lod settings throw now, not after the Variants are generated (`lod: true` needs their heights).
  if (typeof options.lod === 'object') resolveForestLod(options.lod, 1);
  const light: VariantJob['light'] = !options.lod ? false : options.lod === true ? null : (options.lod.lightDefinition ?? null);
  const forestSeed = options.seed ?? 0;
  const seeds = Array.from({ length: count }, (_, i) => variantSeed(forestSeed, i));
  const trees = await Promise.all(seeds.map((seed) => generator.generate({ definition: forest, seed, light }, signal)));

  const dressed = dressing ? dressedVariants(forestSeed, count, dressing.share) : [];
  const prepared: PreparedVariant[] = [];
  for (let i = 0; i < count; i++) {
    const tree = trees[i]!;
    if (!dressing || !dressed[i]) {
      prepared.push(tree);
      continue;
    }
    await nextTask();
    signal.throwIfAborted();
    let climber = routeDressedClimber(dressing, seeds[i]!, tree.data.wood);
    if (light !== false) {
      await nextTask();
      signal.throwIfAborted();
      climber = withLightLevel(climber, keptBranchLevels(definitionForSeed(forest, seeds[i]!), light ?? undefined));
    }
    prepared.push({ ...tree, climber });
  }
  return prepared;
}
