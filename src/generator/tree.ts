import type { TreeDefinition } from '../definition';
import { createRandom } from '../random';
import { growStemsAndBranches } from './branches';
import { flowerGrowth, placeFlowers } from './flowers';
import { fruitGrowth, placeFruit } from './fruit';
import { growthTiming } from './growth';
import type { HabitSkeleton } from './habit';
import { placeLeaves } from './leaves';
import { growRoots, rootSides } from './roots';
import { sculptBranches, sculptLeaves, sculptsFor } from './sculpt';
import { FLARE_SECTIONS } from './trunk';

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
  const stem = { flare: trunk.flare ?? 0, sections: trunk.flareSections ?? FLARE_SECTIONS };
  // Roots come after every branch, so the rest of the wood buffer is the same with or without them.
  const wood = [
    ...branches.map((part, i) => ({ part, sides: sidesOf(part.level), growth: growth.branches[i]!, stem: part.parent === null ? stem : undefined })),
    ...roots.map((part, i) => ({ part, sides: rootSides(definition), growth: growth.roots[i]! })),
  ];
  return { skeleton: { habit: 'tree', branches, leaves, fruit, flowers, roots }, growth, wood, levels: levels.length };
}
