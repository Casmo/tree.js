// Sculpt edits (ADR 0003): pure functions from a Definition to a new Definition with one more hand
// edit for one Seed. The viewport tools and the Sculpt panel only call these; the store then
// regenerates the preview and records an undo step like for any other Definition change.
import { Euler, Quaternion } from 'three/webgpu';
import { extendDefinition, type DefinitionPatch, type Sculpt, type PlantDefinition } from '@casmo/tree.js';

/** True if `path` is `root` or grows from it. */
export const inSubtree = (path: string, root: string): boolean => path === root || path.startsWith(`${root}.`);

/** True for a Tree or Shrub Sculpt on branch `root` or anything growing from it (a Climber Sculpt names a Strand instead). */
const onBranch = (sculpt: Sculpt, root: string): boolean => 'path' in sculpt && inSubtree(sculpt.path, root);

/** Every Sculpt of the Definition, in its Habit Block (a Tree's and a Shrub's Sculpts are alike). */
export const allSculpts = (definition: PlantDefinition): Sculpt[] =>
  definition.habit === 'tree' ? definition.tree.sculpts : definition.habit === 'shrub' ? definition.shrub.sculpts : definition.climber.sculpts;

/** The Sculpts that apply on `seed` (every other Seed ignores them). */
export function sculptsOn(definition: PlantDefinition, seed: number): Sculpt[] {
  return allSculpts(definition).filter((s) => s.seed === seed);
}

function withSculpts<D extends PlantDefinition>(definition: D, sculpts: Sculpt[]): D {
  return extendDefinition(definition, { [definition.habit]: { sculpts } } as DefinitionPatch) as PlantDefinition as D;
}

/**
 * Cuts a branch and everything growing from it on `seed`. Earlier Sculpts of that Seed inside the
 * cut-off part are dropped (they no longer show).
 */
export function cutBranch<D extends PlantDefinition>(definition: D, seed: number, path: string): D {
  const kept = allSculpts(definition).filter((s) => s.seed !== seed || !onBranch(s, path));
  return withSculpts(definition, [...kept, { seed, path, action: 'cut' }]);
}

/** A change made by one drag: a rotation (quaternion x, y, z, w, tree space) and a length factor, about the branch base. */
export interface MoveDelta {
  rotation: [number, number, number, number];
  scale: number;
}

/**
 * Turns and stretches a branch (and everything on it) about its base, as the tree looks now on `seed`.
 * Repeated moves of the same branch fold into its existing `move` Sculpt when no later move of an
 * ancestor or descendant sits between them (the result is the same); otherwise a new Sculpt is added.
 */
export function moveBranch<D extends PlantDefinition>(definition: D, seed: number, path: string, delta: MoveDelta): D {
  const sculpts = allSculpts(definition);
  const related = (s: Sculpt) => s.seed === seed && s.action === 'move' && 'path' in s && (inSubtree(s.path, path) || inSubtree(path, s.path));
  let last = -1;
  sculpts.forEach((s, i) => {
    if (related(s)) last = i;
  });
  const existing = last >= 0 ? sculpts[last]! : null;
  const rotation = new Quaternion(...delta.rotation);
  if (existing?.action === 'move' && 'path' in existing && existing.path === path) {
    const total = rotation.multiply(new Quaternion().setFromEuler(new Euler(...existing.rotation, 'XYZ')));
    const merged: Sculpt = { ...existing, rotation: eulerTuple(total), scale: existing.scale * delta.scale };
    return withSculpts(definition, sculpts.map((s, i) => (i === last ? merged : s)));
  }
  return withSculpts(definition, [...sculpts, { seed, path, action: 'move', rotation: eulerTuple(rotation), scale: delta.scale }]);
}

function eulerTuple(rotation: Quaternion): [number, number, number] {
  const euler = new Euler().setFromQuaternion(rotation, 'XYZ');
  return [euler.x, euler.y, euler.z];
}

/**
 * Paints the leaf coverage (0 = bare .. 1 = all leaves) of the given branches (and everything on them)
 * on `seed`. Painting a branch again replaces its earlier paint; paint that changes nothing (e.g.
 * full coverage where no other paint applies) is left out, so the Definition stays tidy.
 */
export function paintLeaves<D extends PlantDefinition>(definition: D, seed: number, paths: readonly string[], coverage: number): D {
  let sculpts = allSculpts(definition);
  for (const path of paths) {
    sculpts = sculpts.filter((s) => !(s.seed === seed && s.action === 'leaves' && 'path' in s && s.path === path));
    if (leafCoverage(sculpts, seed, path) !== coverage) sculpts = [...sculpts, { seed, path, action: 'leaves', coverage }];
  }
  return sculpts === allSculpts(definition) ? definition : withSculpts(definition, sculpts);
}

/** The painted leaf coverage of branch `path` on `seed` (the last paint covering it wins; 1 if unpainted). */
export function leafCoverage(sculpts: readonly Sculpt[], seed: number, path: string): number {
  let coverage = 1;
  for (const s of sculpts) if (s.seed === seed && s.action === 'leaves' && 'path' in s && inSubtree(path, s.path)) coverage = s.coverage;
  return coverage;
}

/** Removes the Sculpt at `index` of `definition.sculpts`. */
export function removeSculpt<D extends PlantDefinition>(definition: D, index: number): D {
  return withSculpts(definition, allSculpts(definition).filter((_, i) => i !== index));
}

/** Removes every Sculpt made on `seed` (the other Seeds keep theirs). */
export function clearSculpts<D extends PlantDefinition>(definition: D, seed: number): D {
  return withSculpts(definition, allSculpts(definition).filter((s) => s.seed !== seed));
}
