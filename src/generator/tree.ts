import type { TreeDefinition } from '../definition';
import { createRandom } from '../random';
import { growStemsAndBranches } from './branches';
import { flowerGrowth, placeFlowers } from './flowers';
import { fruitGrowth, placeFruit } from './fruit';
import { growthTiming, leafGrowth } from './growth';
import type { HabitSkeleton } from './habit';
import { placeLeaves } from './leaves';
import { growRoots, rootSides } from './roots';
import { sculptBranches, sculptLeaves, sculptsFor } from './sculpt';
import { FLARE_SECTIONS } from './trunk';
import { flareClearance } from './sweep';
import { branchSway, fruitSways, leafSways } from './wind';
import type { SkeletonBranch, TreeSkeleton } from './types';

/**
 * The skeleton builder of Habit Tree: Stems grown up from the ground, branch levels breadth first, the
 * Sculpt pass, then leaves, Fruit and Flowers on the outermost level and Roots below the Stems the Sculpts left.
 *
 * Each part draws from its own `random.fork(<part>)` stream so that adding a new part never shifts the
 * numbers of an existing one.
 */
export function buildTreeSkeleton(definition: TreeDefinition, seed: number): HabitSkeleton {
  const { trunk, branches: levels } = definition.tree;
  const random = createRandom(seed);
  const sculpts = sculptsFor(definition, seed);
  const branches = sculptBranches(growStemsAndBranches(definition, random), sculpts);
  const leaves = sculptLeaves(placeLeaves(definition, branches, levels.length, random.fork('leaves')), sculpts, seed);
  const fruit = placeFruit(definition, branches, levels.length, random.fork('fruit'));
  const flowers = placeFlowers(definition, branches, levels.length, random.fork('flowers'));
  // Roots grow from the Stems the Sculpt pass left, as it left them (ADR 0007).
  const roots = growRoots(
    definition,
    branches.filter((b) => b.parent === null),
    random,
  );
  const partGrowth = growthTiming(definition, seed, branches, leaves);
  const twigGrowth = new Map(branches.map((b, i) => [b.path, partGrowth.branches[i]!]));
  const growth = {
    ...partGrowth,
    fruit: fruitGrowth(seed, fruit, twigGrowth),
    flowers: flowerGrowth(seed, flowers, twigGrowth, definition.flowers?.floweringGrowth),
    // Like the trunk: there from Growth 0, scaled with the whole tree.
    roots: roots.map(() => ({ start: 0, end: 0 })),
  };
  const sidesOf = (level: number) => (level === 0 ? trunk.sides : levels[level - 1]!.sides);
  const stem = { flare: trunk.flare ?? 0, sections: trunk.flareSections ?? FLARE_SECTIONS, ...flareClearance(trunk) };
  // Only branches sway; a Root gets no branch sway and no flutter.
  const sway = branchSway(branches, levels.length);
  // Roots come after every branch, so the rest of the wood buffer is the same with or without them.
  const wood = [
    ...branches.map((part, i) => ({ part, sides: sidesOf(part.level), growth: growth.branches[i]!, sway: sway.get(part.path), stem: part.parent === null ? stem : undefined })),
    ...roots.map((part, i) => ({ part, sides: rootSides(definition), growth: growth.roots[i]! })),
  ];
  const skeleton: TreeSkeleton = { habit: 'tree', branches, leaves, fruit, flowers, roots };
  return {
    skeleton,
    growth,
    wood,
    leafGrowth: leafGrowth(leaves, growth.leaves, branches, growth.branches),
    leafSway: leafSways(leaves, sway),
    fruitSway: fruitSways(fruit, sway),
    flowerSway: fruitSways(flowers, sway),
    levels: levels.length,
    // A Tree bends from the ground, by the height of its tallest Stem.
    wind: { height: trunkHeight(skeleton), trunk: true },
  };
}

/**
 * Height of the tallest (possibly Sculpted) Stem: the scale of a tree's Wind sway. For an upright
 * trunk that is its tip. A Cut may remove every Stem (an empty tree, nothing sways); it is then 1.
 */
export function trunkHeight(skeleton: { branches: readonly SkeletonBranch[] }): number {
  const stems = skeleton.branches.filter((b) => b.parent === null);
  if (stems.length === 0) return 1;
  return Math.max(...stems.flatMap((stem) => stem.points.map((p) => p.position[1])));
}
