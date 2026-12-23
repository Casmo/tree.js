import { extendDefinition, type BranchingDefinition, type BranchLevelDefinition, type DefinitionPatch, type ShrubDefinition, type TreeDefinition } from '../definition';
import { createRandom, seedRandom, type Random } from '../random';
import { woodSeasonAttribute } from '../season/profile';
import { growStemsAndBranches } from './branches';
import { shadeBoughs } from './bough-shading';
import { crownVolume } from './crown';
import { COARSE_SIDES, emptyGeometry, fruitGeometry, fruitGrowth, placeFruit } from './fruit';
import { flowerGeometry, flowerGrowth, placeFlowers } from './flowers';
import { growthTiming, leafGrowth, leafWindow } from './growth';
import { growShrubBranches } from './shrub';
import { trunkHeight } from './tree';
import { shapedLeafGeometry } from './leaf-shapes';
import { placeLeaves } from './leaves';
import { mergeBuffers, sweepBranch } from './mesh';
import { bakeOcclusion } from './occlusion';
import { growRoots, rootSides } from './roots';
import { sculptBranches, sculptLeaves, sculptsFor } from './sculpt';
import { flareClearance, sweptSections } from './sweep';
import { FLARE_SECTIONS } from './trunk';
import { twistedSections } from './twist';
import type { GrowthWindow, LeafGrowth, SkeletonBranch, SkeletonLeaf, PlantData, SkeletonOf } from './types';
import { branchSway, fruitSways, leafSways, writeTrunkSway } from './wind';

/** Fewest sides around a part of the Light level (a triangle). */
const MIN_SIDES = 3;
/** Fewest sections along a part of the Light level. */
const MIN_SECTIONS = 1;

/** Most the leaves of the Light level grow, as a multiple of their size, to fill the crown of a dropped branch level. */
const MAX_LEAF_GROWTH = 2.5;
/** The share of the Full tree's Fruit the Light level keeps (each Fruit by its own stable random number). */
const LIGHT_FRUIT_SHARE = 0.5;
/** The share of the Full Plant's Flowers the Light level keeps (each Flower by its own stable random number, ADR 0026). */
const LIGHT_FLOWER_SHARE = 0.5;

const halfSides = (sides: number) => Math.max(MIN_SIDES, Math.round(sides / 2));
const halfSections = (sections: number) => Math.max(MIN_SECTIONS, Math.round(sections / 2));


/** The Stems of a Tree (its trunk) or a Shrub, and its branch levels. */
function stemsOf(definition: BranchingDefinition): { stems: TreeDefinition['tree']['trunk'] | ShrubDefinition['shrub']['stems']; branches: BranchLevelDefinition[] } {
  return definition.habit === 'tree' ? { stems: definition.tree.trunk, branches: definition.tree.branches } : { stems: definition.shrub.stems, branches: definition.shrub.branches };
}

/**
 * The Light Definition (ADR 0010): the Definition a Forest's Light Detail Level is generated from.
 * Fixed reductions of `definition` (a Tree or a Shrub, ADR 0032: the Stems take the trunk's rule):
 * - about half the sides and sections of the trunk (a Shrub's Stems) and every branch level (at least 3 sides, 1 section),
 *   half the sides of the Roots and half the extra rings of the Root Flare;
 * - the deepest branch level dropped (when there are at least two and it has branches), and the leaves
 *   then grow on the level above, larger by the square root of the dropped level's `count` (at most
 *   {@link MAX_LEAF_GROWTH} times) to keep the crown filled;
 * - with a single branch level kept: half the leaves per branch, larger to keep the same leaf area;
 * - coarse Fruit: half the sides, at most {@link COARSE_SIDES} (at least 3).
 *
 * Then `override` is merged on top (like {@link extendDefinition}: objects deeply, arrays replace) and the
 * result is validated. Pure and deterministic; never mutates `definition`.
 */
export function lightDefinition<D extends BranchingDefinition>(definition: D, override: DefinitionPatch = {}): D {
  const { leaves, fruit } = definition;
  const { branches } = stemsOf(definition);
  const deepest = branches[branches.length - 1];
  const drop = branches.length >= 2 && deepest!.count > 0;
  const halved = drop ? leaves.count : Math.max(1, Math.round(leaves.count / 2));
  const growth = drop ? Math.min(Math.sqrt(deepest!.count), MAX_LEAF_GROWTH) : leaves.count > 0 ? Math.sqrt(leaves.count / halved) : 1;
  const levels = (drop ? branches.slice(0, -1) : branches).map((level) => ({
    ...level,
    sides: halfSides(level.sides),
    sections: halfSections(level.sections),
  }));
  const look = {
    leaves: leaves.count > 0 ? { ...leaves, count: halved, size: leaves.size * growth } : leaves,
    ...(fruit ? { fruit: { ...fruit, sides: Math.min(halfSides(fruit.sides ?? 2 * COARSE_SIDES), COARSE_SIDES) } } : {}),
  };

  const { stems } = stemsOf(definition);
  const flare = 'flare' in stems && stems.flare ? { flareSections: halfSections(stems.flareSections ?? FLARE_SECTIONS) } : {};
  let derived: BranchingDefinition = { ...withStems(definition, { sides: halfSides(stems.sides), sections: halfSections(stems.sections), ...flare }, levels), ...look };
  if (derived.habit === 'tree' && derived.tree.roots) {
    derived = { ...derived, tree: { ...derived.tree, roots: { ...derived.tree.roots, sides: halfSides(rootSides(derived)) } } };
  }
  return extendDefinition(derived, override) as D;
}

/** The Stems and branches of a Tree or a Shrub, before Sculpts, fitted to a Crown Outline as those of `full` are. */
function growBranches(definition: BranchingDefinition, random: Random, full = definition): SkeletonBranch[] {
  return definition.habit === 'tree' ? growStemsAndBranches(definition, random, stemsOf(full).branches) : growShrubBranches(definition, random);
}

/** `definition` with `stems` merged into its Stems (a Tree's trunk) and `branches` as its branch levels. */
function withStems<D extends BranchingDefinition>(definition: D, stems: Partial<TreeDefinition['tree']['trunk']>, branches: BranchLevelDefinition[]): D {
  return (
    definition.habit === 'tree'
      ? { ...definition, tree: { ...definition.tree, trunk: { ...definition.tree.trunk, ...stems }, branches } }
      : { ...definition, shrub: { ...definition.shrub, stems: { ...definition.shrub.stems, ...stems }, branches } }
  ) as D;
}

/** `definition` with its Stems and branch levels swept with the Full Definition's sections. */
function withSections<D extends BranchingDefinition>(definition: D, full: D): D {
  const own = stemsOf(definition);
  const of = stemsOf(full);
  return withStems(
    definition,
    { sections: of.stems.sections },
    own.branches.map((level, i) => ({ ...level, sections: of.branches[i]?.sections ?? level.sections })),
  );
}

/**
 * The Light Detail Level of a Variant (ADR 0010): the Plant of `definition` (a Tree or a Shrub, ADR 0032)
 * and `seed`, generated from its {@link lightDefinition} (with `override`) so that it keeps every surviving
 * branch in place:
 *
 * - the skeleton grows with the Full Definition's sections (branch paths fork their randomness, ADR 0003,
 *   so every branch the Light level keeps lies exactly where it does in the Full tree); the wood mesh then
 *   sweeps only every other skeleton point (the Light sections; a twisted Stem or branch keeps the Sections its Twist needs, ADR 0015) with the Light sides;
 * - leaves grow on the outermost Light branches, and only where the Full tree has leaves on that branch
 *   or the branches growing from it (Sculpts deleting branches or painting leaves carry over);
 * - about half the Full tree's Fruit (each kept or not by its own stable random number) hangs where it
 *   hangs in Full, drawn coarse (a Fruit that is already coarse cannot get fewer faces otherwise);
 * - likewise about half its Flowers sit where they sit in Full, drawn coarser (one vertex per petal around).
 *
 * Growth, Wind and Season attributes are those of the Full tree: a surviving branch (and its Fruit) grows,
 * sways and changes with the Season exactly as in Full (a Shrub's Stems sprout and sway as in Full); a Light leaf grows with the same leaf timing as a
 * Full one (`leafWindow`: from Leaf Start, riding on the nearest Full twig, see {@link lightLeafGrowth}). Leaves and Fruit keep the Full `aLevel`. With `materials.occlusion` the meshes carry
 * `aOcclusion` like Full, so the Light meshes can share the Variant's materials. Pure and deterministic.
 */
export function generateLightPlant<D extends BranchingDefinition>(definition: D, seed: number, override?: DefinitionPatch): PlantData<SkeletonOf<D>> {
  const light = lightDefinition(definition, override);
  const random = createRandom(seed);
  const shrub = definition.habit === 'shrub';
  const fullLevels = stemsOf(definition).branches.length;
  const lightShape = stemsOf(light);
  const lightLevels = lightShape.branches.length;

  // The Full skeleton (no meshes): its Growth, Wind sway, leaf spans and Fruit.
  const fullSculpts = sculptsFor(definition, seed);
  const fullBranches = sculptBranches(growBranches(definition, random), fullSculpts);
  const fullLeaves = sculptLeaves(placeLeaves(definition, fullBranches, fullLevels, random.fork('leaves')), fullSculpts, seed);
  const fullTiming = growthTiming(definition, seed, fullBranches, fullLeaves);
  const fullGrowth = new Map(fullBranches.map((b, i) => [b.path, fullTiming.branches[i]!]));
  const fullFruit = placeFruit(definition, fullBranches, fullLevels, random.fork('fruit'));
  const fullFruitGrowth = fruitGrowth(seed, fullFruit, fullGrowth);
  const kept = fullFruit.map((f) => seedRandom(seed, `light/fruit/${f.id}`) < LIGHT_FRUIT_SHARE);
  const fruit = fullFruit.filter((_, i) => kept[i]);
  const fullFlowers = placeFlowers(definition, fullBranches, fullLevels, random.fork('flowers'));
  const fullFlowerGrowth = flowerGrowth(seed, fullFlowers, fullGrowth, definition.flowers?.floweringGrowth);
  const keptFlower = fullFlowers.map((f) => seedRandom(seed, `light/flower/${f.id}`) < LIGHT_FLOWER_SHARE);
  const flowers = fullFlowers.filter((_, i) => keptFlower[i]);

  // The branches that carry Full leaves (on them or on the branches growing from them).
  const leafy = new Set<string>();
  for (const leaf of fullLeaves) {
    const parts = leaf.branch.split('.');
    for (let n = 1; n <= parts.length; n++) leafy.add(parts.slice(0, n).join('.'));
  }

  // The Light skeleton: the Light shape grown on the Full sections.
  const shape = withSections(light, definition);
  const sculpts = sculptsFor(shape, seed);
  const branches = sculptBranches(growBranches(shape, random, definition), sculpts);
  const leaves = sculptLeaves(placeLeaves(light, branches, lightLevels, random.fork('leaves')), sculpts, seed).filter((leaf) => leafy.has(leaf.branch));
  const roots =
    light.habit === 'tree'
      ? growRoots(
          light,
          branches.filter((b) => b.parent === null),
          random,
        )
      : [];

  // Growth and Wind of the Full tree; a branch only an override adds gets its own.
  const own = growthTiming(light, seed, branches, []);
  const growth = {
    branches: branches.map((b, i) => fullGrowth.get(b.path) ?? own.branches[i]!),
    leaves: leaves.map((leaf) => leafWindow(light, seed, leaf)),
    fruit: fullFruitGrowth.filter((_, i) => kept[i]),
    flowers: fullFlowerGrowth.filter((_, i) => keptFlower[i]),
    roots: roots.map(() => ({ start: 0, end: 0 })),
  };
  // A Shrub's Stems sway like branches (ADR 0027).
  const sway = new Map([...branchSway(branches, lightLevels, shrub), ...branchSway(fullBranches, fullLevels, shrub)]);

  const partOf = (level: number) => (level === 0 ? lightShape.stems : lightShape.branches[level - 1]!);
  // A swept or twisted Stem or branch keeps the Sections its curves need (ADR 0045, 0015), or coarsening would straighten it again.
  const sectionsOf = (level: number) => {
    const part = partOf(level);
    return twistedSections('fan' in part ? part.sections : sweptSections(part.sections, part, level === 0 ? 'stem' : 'branch'), part);
  };
  // A Shrub's Stems sink into the ground like a trunk but have no Root Flare.
  const stemSweep = light.habit === 'tree' ? { flare: light.tree.trunk.flare ?? 0, sections: light.tree.trunk.flareSections ?? FLARE_SECTIONS, ...flareClearance(light.tree.trunk) } : { flare: 0, sections: 0 };
  const woodSeason = woodSeasonAttribute(seed, definition.variation);
  const wood = mergeBuffers([
    ...branches.map((b, i) =>
      sweepBranch(
        coarsen(b, sectionsOf(b.level)),
        partOf(b.level).sides,
        seedRandom(seed, b.path),
        woodSeason,
        growth.branches[i],
        sway.get(b.path),
        b.parent === null ? stemSweep : undefined,
      ),
    ),
    ...(light.habit === 'tree' ? roots.map((root, i) => sweepBranch(root, rootSides(light), seedRandom(seed, root.path), woodSeason, growth.roots[i])) : []),
  ]);
  const leafLevel = fullLevels + 1;
  const leafBuffers = shapedLeafGeometry(leaves, light.leaves, leafLevel, seed, definition.variation, lightLeafGrowth(leaves, growth.leaves, branches, growth.branches, fullBranches, fullGrowth, fullLeaves), leafSways(leaves, sway));
  const fruitBuffers = light.fruit
    ? fruitGeometry(fruit, light.fruit, fullLevels + 2, seed, definition.variation, growth.fruit, fruitSways(fruit, sway))
    : emptyGeometry();
  const flowerBuffers = definition.flowers
    ? flowerGeometry(flowers, definition.flowers.type, fullLevels + 3, seed, definition.variation, growth.flowers, fruitSways(flowers, sway), true)
    : emptyGeometry();
  const skeleton = shrub ? { habit: 'shrub' as const, branches, leaves, fruit, flowers, roots: [] } : { habit: 'tree' as const, branches, leaves, fruit, flowers, roots };
  const height = trunkHeight(skeleton);
  for (const buffers of [wood, leafBuffers, fruitBuffers, flowerBuffers]) writeTrunkSway(buffers, height);
  shadeBoughs(leafBuffers, leaves, light, seed);
  const crown = crownVolume(leafBuffers.positions, branches);
  if (definition.materials.occlusion) bakeOcclusion([wood, leafBuffers, fruitBuffers, flowerBuffers], leafBuffers, crown);
  return { seed, skeleton, wood, leaves: leafBuffers, fruit: fruitBuffers, flowers: flowerBuffers, growth, crown, windHeight: height } as PlantData<SkeletonOf<D>>;
}

/**
 * How each Light leaf grows: with the same leaf timing as a Full one. A Light leaf on a branch that carries
 * Full leaves itself rides on that branch (as in Full). When the Light level dropped the twigs the Full
 * leaves sit on, a Light leaf instead rides on the sprout of the leafy Full twig growing nearest to it from
 * its branch (by `attach`): it shows and grows when the Full leaves there do (not earlier, with its
 * shallower branch). It pivots at its own attachment point, so it stays exactly on its branch, which is
 * fully grown before any of its twigs sprouts.
 */
function lightLeafGrowth(
  leaves: SkeletonLeaf[],
  leafWindows: GrowthWindow[],
  branches: SkeletonBranch[],
  branchWindows: GrowthWindow[],
  fullBranches: SkeletonBranch[],
  fullGrowth: Map<string, GrowthWindow>,
  fullLeaves: SkeletonLeaf[],
): LeafGrowth[] {
  const own = leafGrowth(leaves, leafWindows, branches, branchWindows);
  const carriesLeaves = new Set(fullLeaves.map((leaf) => leaf.branch));
  const twigsOf = new Map<string, SkeletonBranch[]>();
  for (const branch of fullBranches) {
    if (branch.parent === null || !carriesLeaves.has(branch.path)) continue;
    twigsOf.set(branch.parent, [...(twigsOf.get(branch.parent) ?? []), branch]);
  }
  return leaves.map((leaf, l) => {
    const twigs = twigsOf.get(leaf.branch);
    if (carriesLeaves.has(leaf.branch) || !twigs) return own[l]!;
    const twig = twigs.reduce((best, b) => (Math.abs(b.attach - leaf.attach) < Math.abs(best.attach - leaf.attach) ? b : best));
    return { leaf: leafWindows[l]!, twig: fullGrowth.get(twig.path)!, twigOrigin: leaf.position };
  });
}

/** The branch with only `sections` + 1 of its skeleton points (evenly picked, both ends kept) to sweep. */
function coarsen(branch: SkeletonBranch, sections: number): SkeletonBranch {
  const n = branch.points.length - 1;
  if (sections >= n) return branch;
  return { ...branch, points: Array.from({ length: sections + 1 }, (_, k) => branch.points[Math.round((k * n) / sections)]!) };
}
