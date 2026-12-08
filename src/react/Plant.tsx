import { useEffect, useLayoutEffect, useMemo, useState, type Ref } from 'react';
import type { ThreeElements } from '@react-three/fiber';
import type { PlantDefinition, PlantDefinitionInput, TreeForm } from '../definition';
import type { SpeciesDefinition } from '../species/types';
import type { PlantStyle } from '../styles/types';
import type { StyleName } from '../styles/registry';
import { createPlant, type Plant as PlantObject } from '../plant';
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
  /** Season 0 .. 1 (wraps). Only updates a uniform. */
  season?: number;
  /** The Wind this tree sways with. Default: the scene-wide `sceneWind` (what `<Wind>` sets). */
  wind?: WindObject;
  /**
   * The tree's own Tree Shader Hooks (as `tree.shaderHooks`), which stack after the scene-wide ones
   * (`<SceneShaderHooks>`, `<SnowCover>`, `<Wetness>`). Only the parts whose hooks change rebuild their
   * node graph; keep hooks stable (module scope or `useMemo`), as a new function is a new hook. Unset: none.
   */
  shaderHooks?: PlantShaderHooks;
  /** Whether the tree casts shadows. Default true. */
  castShadow?: boolean;
  /** Whether the tree receives shadows. Default true. */
  receiveShadow?: boolean;
  /** Receives the tree.js `Plant` object (a three.js Group). */
  ref?: Ref<PlantObject>;
}

/** Plants this module has disposed of (React StrictMode re-runs effects on the same memoised plant). */
const disposed = new WeakSet<PlantObject>();

/**
 * A procedural Plant. Growth, Season, Wind, Tree Shader Hook and shadow props only update the existing plant; a new
 * `seed`, `definition` (by value) or `style`/`form`/`species` regenerates it. The plant is disposed
 * of on unmount.
 */
export function Plant({
  definition,
  style,
  form = 'broadleaf',
  species,
  seed = 0,
  growth = 1,
  season = 0,
  wind,
  shaderHooks,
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
  const tree = useMemo(
    () => createPlant(JSON.parse(key) as PlantDefinitionInput, { seed, wind, growth, season, shaderHooks }),
    // growth/season/wind/shaderHooks are only the starting values; the effects below keep them in sync.
    [key, seed, generation],
  );

  useEffect(() => {
    if (disposed.has(tree)) setGeneration((g) => g + 1);
    return () => {
      disposed.add(tree);
      tree.dispose();
    };
  }, [tree]);

  useLayoutEffect(() => {
    tree.wind = wind ?? sceneWind;
  }, [tree, wind]);

  useLayoutEffect(() => {
    tree.shaderHooks = shaderHooks ?? {};
  }, [tree, shaderHooks]);

  useLayoutEffect(() => {
    tree.growth = growth;
  }, [tree, growth]);

  useLayoutEffect(() => {
    tree.season = season;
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
