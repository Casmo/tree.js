import { useEffect, useLayoutEffect, useMemo, useState, type Ref } from 'react';
import type { ThreeElements } from '@react-three/fiber';
import type { PlantDefinition, PlantDefinitionInput, TreeForm } from '../definition';
import type { PlantStyle } from '../styles/types';
import type { StyleName } from '../styles/registry';
import { createForest, type Forest as ForestObject } from '../forest';
import { forestPlantKey, type ForestPlacement } from '../forest/placement';
import type { ForestLodOptions } from '../forest/lod';
import type { ForestDressing } from '../forest/dressing';
import { clampGrowth } from '../growth/evaluate';
import { wrapSeason } from '../season/profile';
import { sceneWind, type Wind as WindObject } from '../wind';
import type { PlantShaderHooks } from '../materials/shader-hooks';
import { useStyle } from './useStyle';

type GroupProps = Omit<ThreeElements['group'], 'args' | 'object' | 'children' | 'ref' | 'castShadow' | 'receiveShadow' | 'dispose'>;

/** Where one tree of a `<Forest>` stands, optionally with its own Growth and Season. */
export interface ForestPlantPlacement extends ForestPlacement {
  /** This tree's Growth, 0..1. Default: the forest's `growth`. */
  growth?: number;
  /** This tree's Season, 0..1 (wraps). Default: the forest's `season`. */
  season?: number;
}

export interface ForestProps extends GroupProps {
  /** The Tree Definition every tree is grown from (plain object or parsed JSON). Takes precedence over `style`. */
  definition?: PlantDefinitionInput | PlantDefinition;
  /** A Style (object from {@link useStyle}, or a built-in Style name, loaded on demand: suspends). */
  style?: PlantStyle | StyleName;
  /** Which of the Style's Forms to grow. Default 'broadleaf'. */
  form?: TreeForm;
  /** How many Variants (distinct trees, each drawn instanced). Default 4. Changing it rebuilds the forest. */
  variants?: number;
  /** The forest seed. Default 0. Changing it rebuilds the forest. */
  seed?: number;
  /**
   * The trees. Trees are matched by key (their `id`, or their position without one), so adding or
   * removing placements only plants or cuts those trees; the others keep their look and instance data.
   */
  placements: readonly ForestPlantPlacement[];
  /** Growth of every tree without its own `growth`, 0..1. Default 1. Only rewrites instance data. */
  growth?: number;
  /** Season of every tree without its own `season`, 0..1 (wraps). Default 0. Only rewrites instance data. */
  season?: number;
  /** The Wind the forest sways with. Default: the scene-wide `sceneWind` (what `<Wind>` sets). */
  wind?: WindObject;
  /**
   * Detail Levels (ADR 0010), as `createForest`'s `lod`: `true` for the automatic distances, or the
   * distances. Switching it on or off, or a new `impostorAtlas` or `lightDefinition` (by value),
   * rebuilds the forest; new `light`, `impostor`, `fade`, `camera` or `cull` only write `forest.lod`.
   */
  lod?: boolean | ForestLodOptions;
  /**
   * The Tree Shader Hooks of every tree in the forest, at every Detail Level (as `forest.shaderHooks`),
   * stacked after the scene-wide ones. Keep hooks stable (module scope or `useMemo`). Unset: none.
   */
  shaderHooks?: PlantShaderHooks;
  /**
   * Dresses a share of the Variants with a Climber Species (Dressed Variants, ADR 0032), as `createForest`'s
   * `dress`. A new dressing (by value) rebuilds the forest, as the Climber is routed once per Variant.
   */
  dress?: ForestDressing;
  /** The Forest-wide Climber Growth of the Dressed Variants' Climbers, 0..1. Default 1. Only writes a uniform (`forest.climberGrowth`). */
  climberGrowth?: number;
  /** Whether the trees cast shadows. Default true. */
  castShadow?: boolean;
  /** Whether the trees receive shadows. Default true. */
  receiveShadow?: boolean;
  /** Receives the tree.js `Forest` object (a three.js Group). */
  ref?: Ref<ForestObject>;
}

/** Forests this module has disposed of (React StrictMode re-runs effects on the same memoised forest). */
const disposed = new WeakSet<ForestObject>();

/** The placement without the React-only per-tree state. */
function placementOf(p: ForestPlantPlacement): ForestPlacement {
  const placement = { ...p };
  delete placement.growth;
  delete placement.season;
  return placement;
}

/** What makes a tree stand where it does; a change re-plants the tree. */
function pose(p: ForestPlacement): string {
  const v = p.position;
  const position = Array.isArray(v) ? [v[0], v[1], v[2]] : [(v as { x: number }).x, (v as { y: number }).y, (v as { z: number }).z];
  return JSON.stringify([position, p.rotation ?? 0, p.scale ?? 1]);
}

/** What of `lod` needs a new forest: whether it is on, the Impostor atlas and the Light Definition. */
function lodBuildKey(lod: boolean | ForestLodOptions | undefined): string | null {
  if (!lod) return null;
  const options: Partial<ForestLodOptions> = lod === true ? {} : lod;
  return JSON.stringify([options.impostorAtlas ?? null, options.lightDefinition ?? null]);
}

/**
 * Brings `forest` in line with `placements`: cuts trees that are no longer placed, plants new ones,
 * re-plants moved ones, and writes Growth/Season only where they differ. Untouched trees are not rewritten.
 */
function syncForest(forest: ForestObject, placements: readonly ForestPlantPlacement[], growth: number, season: number): void {
  if (forest.growth !== clampGrowth(growth)) forest.growth = growth;
  if (forest.season !== wrapSeason(season)) forest.season = season;

  const wanted = new Map<string, ForestPlantPlacement>();
  for (const p of placements) {
    const key = forestPlantKey(p);
    if (wanted.has(key)) throw new Error(`<Forest> placements have two trees with key "${key}"`);
    wanted.set(key, p);
  }
  for (const tree of forest.plants) {
    const p = wanted.get(tree.key);
    if (!p || pose(p) !== pose(tree.placement)) forest.removePlant(tree);
  }
  for (const [key, p] of wanted) {
    const tree = forest.get(key) ?? forest.addPlant(placementOf(p));
    const g = p.growth ?? growth;
    const s = p.season ?? season;
    if (tree.growth !== clampGrowth(g)) tree.growth = g;
    if (tree.season !== wrapSeason(s)) tree.season = s;
  }
}

/**
 * Many trees of one Definition, drawn instanced (a `Forest`). Changing `placements` plants or cuts
 * only the affected trees; Growth, Season, Wind, Climber Growth, Tree Shader Hook and shadow props only update instance
 * data, uniforms and meshes; changing `lod` distances, fade or camera only writes `forest.lod`. A new `definition`
 * or `dress` (by value), `style`/`form`, `variants`, `seed`, or switching `lod` on or off rebuilds the forest.
 * The forest is disposed of on unmount.
 */
export function Forest({
  definition,
  style,
  form = 'broadleaf',
  variants = 4,
  seed = 0,
  placements,
  growth = 1,
  season = 0,
  wind,
  shaderHooks,
  dress,
  climberGrowth = 1,
  castShadow = true,
  receiveShadow = true,
  lod,
  ref,
  ...groupProps
}: ForestProps) {
  const styleObject = definition === undefined && typeof style === 'string' ? useStyle(style) : style;
  const source = definition ?? (typeof styleObject === 'object' ? styleObject[form] : undefined);
  if (source === undefined) throw new Error('<Forest> needs a `definition` or a `style`.');
  const key = JSON.stringify(source);

  const lodKey = lodBuildKey(lod);
  const dressKey = dress ? JSON.stringify(dress) : null;

  const [generation, setGeneration] = useState(0);
  const forest = useMemo(
    () => createForest(JSON.parse(key) as PlantDefinitionInput, [], { variants, seed, wind, growth, season, lod, shaderHooks, dress, climberGrowth }),
    // placements/growth/season/wind/shaderHooks/climberGrowth and the live lod settings are synced by the layout effects below.
    [key, variants, seed, lodKey, dressKey, generation],
  );

  useEffect(() => {
    if (disposed.has(forest)) setGeneration((g) => g + 1);
    return () => {
      disposed.add(forest);
      forest.dispose();
    };
  }, [forest]);

  useLayoutEffect(() => {
    forest.wind = wind ?? sceneWind;
  }, [forest, wind]);

  useLayoutEffect(() => {
    forest.shaderHooks = shaderHooks ?? {};
  }, [forest, shaderHooks]);

  useLayoutEffect(() => {
    forest.climberGrowth = climberGrowth;
  }, [forest, climberGrowth]);

  // The live part of `lod`, with the defaults the forest itself fills in.
  const live = forest.resolveLod(lod);
  useLayoutEffect(() => {
    const current = forest.lod;
    if (!live || !current) return;
    const { light, impostor, fade, camera, cull } = live;
    if (light !== current.light || impostor !== current.impostor || fade !== current.fade || camera !== current.camera || cull?.margin !== current.cull?.margin) {
      forest.lod = { light, impostor, fade, camera, cull };
    }
  }, [forest, live?.light, live?.impostor, live?.fade, live?.camera, live?.cull?.margin]);

  useLayoutEffect(() => {
    syncForest(forest, placements, growth, season);
  }, [forest, placements, growth, season]);

  useLayoutEffect(() => {
    for (const variant of forest.variants) {
      for (const mesh of variant.meshes) {
        mesh.castShadow = castShadow;
        mesh.receiveShadow = receiveShadow;
      }
    }
  }, [forest, castShadow, receiveShadow, placements]);

  return <primitive object={forest} ref={ref} {...groupProps} />;
}
