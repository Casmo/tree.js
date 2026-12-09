import { useEffect, useLayoutEffect, useMemo, useState, type Ref } from 'react';
import type { ThreeElements } from '@react-three/fiber';
import type { PlantDefinition, PlantDefinitionInput, TreeForm } from '../definition';
import type { SpeciesDefinition } from '../species/types';
import type { PlantStyle } from '../styles/types';
import type { StyleName } from '../styles/registry';
import { createPlant, DEFAULT_CLIMBER_LIGHT, type ClimberLodOptions, type ClimberMode, type Host, type Plant as PlantObject } from '../plant';
import { sceneWind, type Wind as WindObject } from '../wind';
import type { PlantShaderHooks } from '../materials/shader-hooks';
import { useStyle } from './useStyle';

type GroupProps = Omit<ThreeElements['group'], 'args' | 'object' | 'children' | 'ref' | 'castShadow' | 'receiveShadow' | 'dispose'>;

export interface PlantProps extends GroupProps {
  /** The Plant Definition to grow (plain object or parsed JSON). Takes precedence over `style`. */
  definition?: PlantDefinitionInput | PlantDefinition;
  /**
   * A Style: its Definition for `form` is grown. Pass the object from {@link useStyle}, or a
   * built-in Style name, which is loaded on demand (the component suspends until it is there).
   */
  style?: PlantStyle | StyleName;
  /** Which of the Style's Forms to grow. Default 'broadleaf'. */
  form?: TreeForm;
  /** A Species (e.g. `oak` from `@casmo/tree.js/species`) to grow in `style`: `style.apply(species)` instead of a Form. */
  species?: SpeciesDefinition;
  /** Picks one individual tree within the Definition's ranges. Default 0. Changing it regenerates the tree. */
  seed?: number;
  /** Growth 0 (sapling) .. 1 (default). Only updates a uniform. */
  growth?: number;
  /** Season 0 .. 1 (wraps; default 0, or a riding Climber's Host Tree's Season). Only updates a uniform. */
  season?: number;
  /** The Wind this tree sways with. Default: the scene-wide `sceneWind` (what `<Wind>` sets), or a riding Climber's Host Tree's Wind. */
  wind?: WindObject;
  /**
   * The tree's own Tree Shader Hooks (as `tree.shaderHooks`), which stack after the scene-wide ones
   * (`<SceneShaderHooks>`, `<SnowCover>`, `<Wetness>`). Only the parts whose hooks change rebuild their
   * node graph; keep hooks stable (module scope or `useMemo`), as a new function is a new hook. Unset: none.
   */
  shaderHooks?: PlantShaderHooks;
  /**
   * A Climber's Host (as `createPlant`'s `host`): the three.js objects it grows over, a tree.js Tree to Ride
   * among them. A new Host (other `objects`, `points` or `clear` entries; the lists are compared entry by entry,
   * so an inline object is fine) calls `plant.setHost(host)`, which re-routes the same Climber (no new Plant);
   * a Host changed in place is found by the Host Watch (`watchHost`). Other Habits ignore it.
   */
  host?: Host;
  /** A Climber's Reach limit, metres (as `createPlant`'s `reach`). Changing it creates a new Climber. */
  reach?: number;
  /** A Climber's Climber Mode, `auto`, `climb` or `trail` (as `createPlant`'s `mode`). Changing it creates a new Climber. */
  mode?: ClimberMode;
  /**
   * A standalone Climber's Detail Levels (as `createPlant`'s `lod`, WebGPU only). Switching it on or off creates
   * a new Climber; new `light` or `camera` only write `plant.lod`. Other Habits ignore it.
   */
  lod?: boolean | ClimberLodOptions;
  /** Whether a Climber's Host Watch looks for Host changes every frame (as `createPlant`'s `watchHost`). Default true. Changing it creates a new Climber. */
  watchHost?: boolean;
  /** How long a Climber's Re-route transition plays, seconds (as `createPlant`'s `transition`). Changing it creates a new Climber. */
  transition?: number;
  /** Whether a Climber's Re-routes run in a Web Worker (as `createPlant`'s `worker`). Default true. Changing it creates a new Climber. */
  worker?: boolean;
  /** Whether the tree casts shadows. Default true. */
  castShadow?: boolean;
  /** Whether the tree receives shadows. Default true. */
  receiveShadow?: boolean;
  /** Receives the tree.js `Plant` object (a three.js Group). */
  ref?: Ref<PlantObject>;
}

/** Plants this module has disposed of (React StrictMode re-runs effects on the same memoised plant). */
const disposed = new WeakSet<PlantObject>();
/** The Host each Climber was last routed on through its props. */
const routedOn = new WeakMap<PlantObject, Host | undefined>();

/** Whether two Hosts list the same objects, Attachment Points and Clear Zones (so an inline `host={{ objects: [wall] }}` is no new Host). */
function sameHost(a: Host | undefined, b: Host | undefined): boolean {
  if (a === b) return true;
  const same = <T,>(x: readonly T[] | undefined, y: readonly T[] | undefined) => (x ?? []).length === (y ?? []).length && (x ?? []).every((v, i) => v === y![i]);
  return !!a && !!b && same(a.objects, b.objects) && same(a.points, b.points) && same(a.clear, b.clear);
}

/**
 * A procedural Plant. Growth, Season, Wind, Tree Shader Hook and shadow props only update the existing plant, and so
 * do a Climber's `host` (`plant.setHost`) and `lod` distances; a new `seed`, `definition` (by value),
 * `style`/`form`/`species`, or a Climber's `reach`, `mode`, `watchHost`, `transition`, `worker` or switching `lod`
 * on or off regenerates it. The plant is disposed of on unmount.
 */
export function Plant({
  definition,
  style,
  form = 'broadleaf',
  species,
  seed = 0,
  growth = 1,
  season,
  wind,
  shaderHooks,
  host,
  reach,
  mode,
  lod,
  watchHost,
  transition,
  worker,
  castShadow = true,
  receiveShadow = true,
  ref,
  ...groupProps
}: PlantProps) {
  // `use()` (behind useStyle) may be called conditionally, so a style name suspends right here.
  const styleObject = definition === undefined && typeof style === 'string' ? useStyle(style) : style;
  const source = definition ?? (typeof styleObject === 'object' ? (species ? styleObject.apply(species) : styleObject[form]) : undefined);
  if (source === undefined) throw new Error('<Plant> needs a `definition` or a `style`.');
  // Compare Definitions by value, so an inline object literal does not regenerate on every render.
  const key = JSON.stringify(source);

  // Bumped when StrictMode disposed the memoised tree, to grow a fresh one.
  const [generation, setGeneration] = useState(0);
  const lodOn = lod !== undefined && lod !== false;
  const tree = useMemo(
    () => {
      const plant = createPlant(JSON.parse(key) as PlantDefinitionInput, { seed, wind, growth, season, shaderHooks, host, reach, mode, lod, watchHost, transition, worker });
      routedOn.set(plant, host);
      return plant;
    },
    // growth/season/wind/shaderHooks/host and the live lod settings are only the starting values; the effects below keep them in sync.
    [key, seed, reach, mode, lodOn, watchHost, transition, worker, generation],
  );

  useEffect(() => {
    if (disposed.has(tree)) setGeneration((g) => g + 1);
    return () => {
      disposed.add(tree);
      tree.dispose();
    };
  }, [tree]);

  useLayoutEffect(() => {
    // Without a `wind` prop: the default, which for a Climber riding a Tree is the Tree's Wind (ADR 0025).
    tree.wind = wind ?? tree.hostTree?.wind ?? sceneWind;
  }, [tree, wind]);

  useLayoutEffect(() => {
    tree.shaderHooks = shaderHooks ?? {};
  }, [tree, shaderHooks]);

  // A new Host re-routes the same Climber (ADR 0030); the one it was created on is not given again.
  useLayoutEffect(() => {
    if (tree.definition.habit !== 'climber' || sameHost(routedOn.get(tree), host)) return;
    routedOn.set(tree, host);
    tree.setHost(host);
  }, [tree, host]);

  // The live part of a Climber's `lod`.
  const light = typeof lod === 'object' ? lod.light : undefined;
  const camera = typeof lod === 'object' ? lod.camera : undefined;
  useLayoutEffect(() => {
    const current = tree.lod;
    if (!current) return;
    const next = { light: light ?? DEFAULT_CLIMBER_LIGHT, camera: camera ?? null };
    if (next.light !== current.light || next.camera !== current.camera) tree.lod = next;
  }, [tree, light, camera]);

  useLayoutEffect(() => {
    tree.growth = growth;
  }, [tree, growth]);

  useLayoutEffect(() => {
    // Without a `season` prop a Climber riding a Tree follows the Tree's Season (ADR 0025); others start at 0.
    if (season !== undefined) tree.season = season;
    else if (tree.hostTree) tree.followHostSeason = true;
    else tree.season = 0;
  }, [tree, season]);

  useLayoutEffect(() => {
    for (const mesh of [tree.wood, tree.leaves, tree.fruit, tree.flowers]) {
      mesh.castShadow = castShadow;
      mesh.receiveShadow = receiveShadow;
    }
  }, [tree, castShadow, receiveShadow]);

  return <primitive object={tree} ref={ref} {...groupProps} />;
}

/** A procedural tree: a shortcut for {@link Plant} (a tree is a Plant with Habit Tree). Takes the same props. */
export function Tree(props: PlantProps) {
  return <Plant {...props} />;
}
