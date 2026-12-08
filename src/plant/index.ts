import { parseDefinition, type DefinitionOf, type PlantDefinition, type PlantDefinitionInput, type TreeDefinition } from '../definition';
import { generatePlant } from '../generator';
import { hostSurface, hostTreeMatrix, riddenTree, type Host } from '../host';
import { Plant, type PlantOptions } from './Plant';

export { Plant, type PlantOptions } from './Plant';
export type { Host } from '../host';

export interface CreatePlantOptions extends PlantOptions {
  /** Picks one individual plant within the Definition's ranges. Default 0. */
  seed?: number;
  /**
   * A Climber's Host (ADR 0024): the three.js objects it grows over, given at runtime and never part of
   * the Definition. The same Definition, Seed and Host always give the same Climber. Without one (or with
   * no surface within its Reach) a Climber spreads as ground cover. Other Habits ignore it.
   *
   * A Climber on a tree.js Tree (the first Tree among the objects) Rides it (ADR 0025): it sways with the
   * Tree's Wind Response, phase and Wind, grows with the Tree's Growth (its own Growth capped by the Tree's,
   * with no Re-route) and follows the Tree's Season unless `season` is given (see `Plant.followHostSeason`).
   */
  host?: Host;
  /**
   * A Climber's Reach limit, metres (> 0): lowers the Reach its Seed picks in the Species' range, so one
   * Species can cover a small porch or a big facade. Other Habits ignore it.
   */
  reach?: number;
}

/**
 * Grows a Plant from a Plant Definition (plain object or parsed JSON) and a Seed and
 * returns a three.js object to add to a scene rendered by `WebGPURenderer`.
 * Throws `DefinitionError` for an invalid Definition.
 *
 * A Climber is routed over its `host` at once (synchronously), from its Rooting Point: the Plant's
 * position, which is its origin when it is created (place the Host around it, or give the Host in the
 * space of the Climber's future parent with the Climber at its origin). The Host is read, never changed.
 */
export function createPlant<I extends PlantDefinitionInput | PlantDefinition>(definition: I, options: CreatePlantOptions = {}): Plant<DefinitionOf<I>> {
  const parsed = parseDefinition(definition) as PlantDefinition;
  const seed = options.seed ?? 0;
  if (options.reach !== undefined && !(options.reach > 0)) throw new RangeError(`A Climber's reach must be a number > 0, got ${options.reach}`);
  // Only a Climber reads its Host (and so loads the Host queries' acceleration structures).
  const climber = parsed.habit === 'climber';
  const context = climber ? { host: hostSurface(options.host), reach: options.reach } : {};
  // A Climber on a tree.js Tree Rides it (ADR 0025): routed once on its full-grown wood, then swaying,
  // growing and changing Season with it on the GPU.
  const tree = climber ? riddenTree(options.host) : undefined;
  const ride = tree && { tree: tree as unknown as Plant, toClimber: hostTreeMatrix(tree) };
  const plantOptions = { growth: options.growth, wind: options.wind, season: options.season, textures: options.textures, shaderHooks: options.shaderHooks };
  return new Plant(parsed, generatePlant(parsed, seed, context), plantOptions, ride) as unknown as Plant<DefinitionOf<I>>;
}

/**
 * Shortcut for {@link createPlant} with a Tree Definition: grows a tree (a Plant with Habit Tree)
 * from a Definition and a Seed. Throws `DefinitionError` for an invalid Definition.
 */
export function createTree(definition: PlantDefinitionInput | PlantDefinition, options: CreatePlantOptions = {}): Plant<TreeDefinition> {
  return createPlant(definition, options) as Plant<TreeDefinition>;
}
