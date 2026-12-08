import { parseDefinition, type PlantDefinition, type PlantDefinitionInput } from '../definition';
import { generatePlant } from '../generator';
import { Plant, type PlantOptions } from './Plant';

export { Plant, type PlantOptions } from './Plant';

export interface CreatePlantOptions extends PlantOptions {
  /** Picks one individual plant within the Definition's ranges. Default 0. */
  seed?: number;
}

/**
 * Grows a Plant from a Plant Definition (plain object or parsed JSON) and a Seed and
 * returns a three.js object to add to a scene rendered by `WebGPURenderer`.
 * Throws `DefinitionError` for an invalid Definition.
 */
export function createPlant(definition: PlantDefinitionInput | PlantDefinition, options: CreatePlantOptions = {}): Plant {
  const parsed = parseDefinition(definition);
  const seed = options.seed ?? 0;
  return new Plant(parsed, generatePlant(parsed, seed), {
    growth: options.growth,
    wind: options.wind,
    season: options.season,
    textures: options.textures,
    shaderHooks: options.shaderHooks,
  });
}

/**
 * Shortcut for {@link createPlant} with a Tree Definition: grows a tree (a Plant with Habit Tree)
 * from a Definition and a Seed. Throws `DefinitionError` for an invalid Definition.
 */
export function createTree(definition: PlantDefinitionInput | PlantDefinition, options: CreatePlantOptions = {}): Plant {
  return createPlant(definition, options);
}
