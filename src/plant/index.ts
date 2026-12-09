import { parseDefinition, type DefinitionOf, type PlantDefinition, type PlantDefinitionInput, type TreeDefinition } from '../definition';
import { buildClimber, CLIMBER_MODES, generatePlant, type ClimberMode } from '../generator';
import { hostContext, hostTreeMatrix, riddenTree, type Host, type HostTree } from '../host';
import { DEFAULT_TRANSITION, Plant, type PlantHostKind, type PlantOptions, type PlantReroutes } from './Plant';
import { ClimberRerouter, timeSlicedRunner, workerRunner } from './reroute';
import { resolveClimberLod, type ClimberLodOptions } from './strand-levels';

export { DEFAULT_TRANSITION, Plant, type PlantEventMap, type PlantHostKind, type PlantOptions } from './Plant';
export type { AttachmentPoint, Host } from '../host';
export type { ClimberMode } from '../generator';
export { DEFAULT_CLIMBER_LIGHT, type ClimberLodOptions, type ClimberLodSettings } from './strand-levels';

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
  /**
   * A Climber's Climber Mode (ADR 0024): `auto` (default) climbs, then spills over edges and trails; `climb`
   * never lets go of the Host, so it only covers it; `trail` heads down, spreads across and hangs long
   * Curtains, as from a balcony planter. It only changes weights, so each mode is stable per Seed. Other
   * Habits ignore it.
   */
  mode?: ClimberMode;
  /**
   * A standalone Climber's Detail Levels (ADR 0032; opt-in, WebGPU only): every Strand draws Full, or
   * Light (half the sides, half the leaves made larger, about half the Flowers and Fruit) once its nearest
   * point is `light` metres or more from the camera, so a long ivy wall thins with distance. `true` uses
   * {@link DEFAULT_CLIMBER_LIGHT}. Without it nothing changes. On WebGPURenderer's WebGL2 fallback it is
   * ignored (one console warning). There is no Impostor. Other Habits ignore it.
   */
  lod?: boolean | ClimberLodOptions;
  /**
   * Whether a Climber's Host Watch looks for Host changes every frame it is drawn (ADR 0030; default true):
   * a Host object moved (or the Climber moved against its Host), a geometry swapped or its positions flagged
   * for update, Attachment Points or Clear Zones moved, a host Tree regrown. Turn it off when the app reports
   * every change itself (`plant.hostChanged`). Other Habits ignore it.
   */
  watchHost?: boolean;
  /**
   * How long a Climber's Re-route transition plays, seconds (ADR 0030; default {@link DEFAULT_TRANSITION}):
   * the cut parts shrink back to their cut point in the first third, then the new parts grow out. 0 swaps at
   * once. The old routing stays on show until the new one is ready either way. Other Habits ignore it.
   */
  transition?: number;
  /**
   * Whether a Climber's Re-routes run in a Web Worker (ADR 0030; default true), so a Host change never hitches
   * a frame. Where Workers are unavailable (Node, tests, a bundler that cannot load the Worker) they run
   * time-sliced on the main thread on their own (about 1.5 ms per frame); `false` always does. Both give the
   * same Climber. The first route at createPlant is synchronous either way. Other Habits ignore it.
   */
  worker?: boolean;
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
  const climber = parsed.habit === 'climber';
  const context = climber ? { ...hostContext(options.host), reach: options.reach, mode: options.mode } : {};
  // A Climber on a tree.js Tree Rides it (ADR 0025): routed once on its full-grown wood, then swaying,
  // growing and changing Season with it on the GPU.
  const tree = climber ? riddenTree(options.host) : undefined;
  const ride = tree && { tree: tree as unknown as Plant, toClimber: hostTreeMatrix(tree) };
  const plantOptions: PlantOptions = {
    growth: options.growth,
    wind: options.wind,
    season: options.season,
    textures: options.textures,
    shaderHooks: options.shaderHooks,
  };
  if (parsed.habit === 'climber') {
    const transition = options.transition ?? DEFAULT_TRANSITION;
    if (!(transition >= 0)) throw new RangeError(`A Climber's transition must be a number of seconds >= 0, got ${options.transition}`);
    const lod = resolveClimberLod(options.lod);
    const build = buildClimber({ definition: parsed, seed, context });
    const plant = new Plant(parsed, build.levels.full.data, plantOptions, ride);
    if (lod) plant.useStrandDetailLevels(build.levels, lod);
    const reroutes = new ClimberRerouter(plant, options.host, build.routing, {
      definition: parsed,
      seed,
      reach: options.reach,
      mode: options.mode,
      watch: options.watchHost ?? true,
      runner: options.worker === false ? timeSlicedRunner() : workerRunner({ light: lod !== null }),
      commit: (next) => plant.applyReroute(next, tree && hostTreeMatrix(tree, plant)),
    });
    plant.useReroutes(climberReroutes(plant, reroutes, tree), build.levels.full, transition);
    plant.hostKind = hostKindOf(options.host, tree);
    return plant as unknown as Plant<DefinitionOf<I>>;
  }
  return new Plant(parsed, generatePlant(parsed, seed, context), plantOptions, ride) as unknown as Plant<DefinitionOf<I>>;
}

/** What a Climber grows over (see `Plant.hostKind`). */
function hostKindOf(host: Host | undefined, tree: HostTree | undefined): PlantHostKind {
  return tree ? 'tree' : host?.objects?.length ? 'objects' : host?.points?.length ? 'points' : 'none';
}

/**
 * A Climber's Re-routes as its Plant drives them: setHost refuses a Host that Rides another Tree than the one it
 * Rides (ADR 0025), and keeps `plant.hostKind` up to date.
 */
function climberReroutes(plant: Plant, reroutes: ClimberRerouter, tree: HostTree | undefined): PlantReroutes {
  return {
    get rerouting() {
      return reroutes.rerouting;
    },
    get settled() {
      return reroutes.settled;
    },
    beforeRender: () => reroutes.beforeRender(),
    hostChanged: (object) => reroutes.hostChanged(object),
    setHost(host) {
      if (riddenTree(host) !== tree) throw new Error('A Climber keeps the Host Tree it Rides: a Host that Rides another Tree (or none where it rode one, or one where it rode none) needs a new Climber');
      reroutes.setHost(host);
      plant.hostKind = hostKindOf(host, tree);
    },
    dispose: () => reroutes.dispose(),
  };
}

/**
 * Shortcut for {@link createPlant} with a Tree Definition: grows a tree (a Plant with Habit Tree)
 * from a Definition and a Seed. Throws `DefinitionError` for an invalid Definition.
 */
export function createTree(definition: PlantDefinitionInput | PlantDefinition, options: CreatePlantOptions = {}): Plant<TreeDefinition> {
  return createPlant(definition, options) as Plant<TreeDefinition>;
}
