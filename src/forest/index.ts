import { parseDefinition, type PlantDefinition, type PlantDefinitionInput } from '../definition';
import { Forest, type ForestOptions } from './Forest';
import type { ForestPlacement } from './placement';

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
