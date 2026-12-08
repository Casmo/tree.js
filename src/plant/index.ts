import { parseDefinition, type DefinitionOf, type PlantDefinition, type PlantDefinitionInput, type TreeDefinition } from '../definition';
import { CLIMBER_MODES, generatePlant, type ClimberMode } from '../generator';
import { hostContext, type Host } from '../host';
import { Plant, type PlantOptions } from './Plant';

export { Plant, type PlantOptions } from './Plant';
export type { AttachmentPoint, Host } from '../host';
export type { ClimberMode } from '../generator';

export interface CreatePlantOptions extends PlantOptions {
  /** Picks one individual plant within the Definition's ranges. Default 0. */
  seed?: number;
  /**
   * A Climber's Host (ADR 0024): the three.js objects it grows over, given at runtime and never part of
   * the Definition. The same Definition, Seed and Host always give the same Climber. Without one (or with
   * no surface within its Reach) a Climber spreads as ground cover. Other Habits ignore it.
   */
  host?: Host;
  /**
   * A Climber's Reach limit, metres (> 0): lowers the Reach its Seed picks in the Species' range, so one
   * Species can cover a small porch or a big facade. Other Habits ignore it.
   */
  reach?: number;
  /**
   * A Climber's Climber Mode (ADR 0024): `auto` (default) climbs, then spills over edges and trails; `climb`
   * never lets go of the Host, so it only covers it; `trail` heads down, spreads across and hangs long
   * Curtains, as from a balcony planter. It only changes weights, so each mode is stable per Seed. Other
   * Habits ignore it.
   */
  mode?: ClimberMode;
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
  if (options.mode !== undefined && !CLIMBER_MODES.includes(options.mode)) {
    throw new RangeError(`A Climber Mode must be one of ${CLIMBER_MODES.join(', ')}, got ${String(options.mode)}`);
  }
  // Only a Climber reads its Host (and so loads the Host queries' acceleration structures).
  const context = parsed.habit === 'climber' ? { ...hostContext(options.host), reach: options.reach, mode: options.mode } : {};
  return new Plant(parsed, generatePlant(parsed, seed, context), {
    growth: options.growth,
    wind: options.wind,
    season: options.season,
    textures: options.textures,
    shaderHooks: options.shaderHooks,
  }) as unknown as Plant<DefinitionOf<I>>;
}

/**
 * Shortcut for {@link createPlant} with a Tree Definition: grows a tree (a Plant with Habit Tree)
 * from a Definition and a Seed. Throws `DefinitionError` for an invalid Definition.
 */
export function createTree(definition: PlantDefinitionInput | PlantDefinition, options: CreatePlantOptions = {}): Plant<TreeDefinition> {
  return createPlant(definition, options) as Plant<TreeDefinition>;
}
