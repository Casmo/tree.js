import { cos, sin } from '../math';
import type { Keyframe, ShrubDefinition, StemsDefinition } from '../definition';
import { createRandom, type Random } from '../random';
import { sampleTrack } from '../season/profile';
import { growBranchLevels } from './branches';
import { flowerGrowth, placeFlowers } from './flowers';
import { fruitGrowth, placeFruit } from './fruit';
import { growthTiming, leafGrowth } from './growth';
import type { HabitSkeleton } from './habit';
import { placeLeaves } from './leaves';
import { sculptBranches, sculptLeaves, sculptsFor } from './sculpt';
import { twistPath, type CorkscrewAlong } from './twist';
import { trunkHeight } from './tree';
import type { ShrubSkeleton, SkeletonBranch, SkeletonPoint, Vec3 } from './types';
import { add, normalize, scale } from './vec';
import { branchSway, fruitSways, leafSways } from './wind';

const DEG = Math.PI / 180;
/** The golden angle: Stem i stands this much further round the clump than Stem i - 1, so the Stems spread evenly. */
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
/** Seed range of each Stem's place round the clump: ± this fraction of the golden angle. */
const AZIMUTH_JITTER = 0.3;
/** How far `arch` = 1 turns a Stem down over its whole length (sum of per-section pulls), like a branch's gravity. */
const ARCH_PER_STEM = 2.5;
/**
 * The share of the Growth timeline over which the Stems sprout: Stem i sprouts in the i-th of `count` equal
 * slices of it, at a Seed-picked point, so the number of Stems rises steadily with Growth.
 */
const SPROUT_SPAN = 0.6;

/**
 * The skeleton builder of Habit Shrub (ADR 0027): a clump of thin Stems from the ground, the Tree's branch
 * levels on them, the Sculpt pass, then leaves, Fruit and Flowers on the outermost level. No Roots.
 * The Stems sway like branches and sprout staggered over Growth (each its own `sprout`).
 *
 * As on a Tree each part draws from its own `random.fork(<part>)` stream: the Stems from
 * `fork('stems')` (one `fork(i)` per Stem), the branches from `fork('branches')`.
 */
export function buildShrubSkeleton(definition: ShrubDefinition, seed: number): HabitSkeleton {
  const { stems: stemShape, branches: levels } = definition.shrub;
  const random = createRandom(seed);
  const sculpts = sculptsFor(definition, seed);
  const branches = sculptBranches(growShrubBranches(definition, random), sculpts);
  const leaves = sculptLeaves(placeLeaves(definition, branches, levels.length, random.fork('leaves')), sculpts, seed);
  const fruit = placeFruit(definition, branches, levels.length, random.fork('fruit'));
  const flowers = placeFlowers(definition, branches, levels.length, random.fork('flowers'));
  const partGrowth = growthTiming(definition, seed, branches, leaves);
  const twigGrowth = new Map(branches.map((b, i) => [b.path, partGrowth.branches[i]!]));
  const growth = {
    ...partGrowth,
    fruit: fruitGrowth(seed, fruit, twigGrowth),
    flowers: flowerGrowth(seed, flowers, twigGrowth, definition.flowers?.floweringGrowth),
    roots: [],
  };
  const sidesOf = (level: number) => (level === 0 ? stemShape.sides : levels[level - 1]!.sides);
  // A Stem's base ring sinks into the ground like a trunk's, but it has no Root Flare.
  const stem = { flare: 0, sections: 0 };
  // The thin Stems sway like branches from the ground (ADR 0027), rather than standing stiff like a trunk.
  const sway = branchSway(branches, levels.length, true);
  const wood = branches.map((part, i) => ({ part, sides: sidesOf(part.level), growth: growth.branches[i]!, sway: sway.get(part.path), stem: part.parent === null ? stem : undefined }));
  const skeleton: ShrubSkeleton = { habit: 'shrub', branches, leaves, fruit, flowers, roots: [] };
  return {
    skeleton,
    growth,
    wood,
    leafGrowth: leafGrowth(leaves, growth.leaves, branches, growth.branches),
    leafSway: leafSways(leaves, sway),
    fruitSway: fruitSways(fruit, sway),
    flowerSway: fruitSways(flowers, sway),
    levels: levels.length,
    wind: { height: trunkHeight(skeleton), trunk: true },
  };
}

/**
 * The Stems of a Shrub and every branch on them, before Sculpts: the Stems from `random.fork('stems')`, the
 * branches from `random.fork('branches')`, with each Corkscrew Stem passed on for Follow Twist.
 */
export function growShrubBranches(definition: ShrubDefinition, random: Random): SkeletonBranch[] {
  const { stems: shape, branches: levels } = definition.shrub;
  const corkscrews = new Map<string, CorkscrewAlong>();
  const stems = growStems(shape, random.fork('stems'), corkscrews);
  return [...stems, ...growBranchLevels(levels, stems, random.fork('branches'), corkscrews)];
}

/** A Crown Shape curve's multiplier at a Stem's place in the clump; an absent curve is flat (1). */
const crownShape = (curve: Keyframe<number>[] | undefined, u: number) => (curve ? sampleTrack(curve, u) : 1);

/**
 * The clump: a Seed-picked number of Stems in `count`, paths "0", "1", ... Stem i stands round the clump by
 * the golden angle and at a Seed-picked place `u` from its centre (0) to its edge (1), leans out by `u` × Fan
 * (times the angle curve), is `length` long (times the length curve and its variation), and arches over by
 * Arch. Each Stem draws from its own `random.fork(i)` (its Twist turns from that stream's `fork('twist')`),
 * so Stems are stable when the count range changes.
 */
function growStems(shape: StemsDefinition, random: Random, corkscrews: Map<string, CorkscrewAlong>): SkeletonBranch[] {
  const count = random.int(shape.count[0], shape.count[1]);
  const turn = random.range(0, Math.PI * 2);
  const stems: SkeletonBranch[] = [];
  for (let i = 0; i < count; i++) {
    const r = random.fork(i);
    const azimuth = turn + (i + r.range(-AZIMUTH_JITTER, AZIMUTH_JITTER)) * GOLDEN_ANGLE;
    // Even over the clump's area: as many Stems near the edge as its larger ring holds.
    const u = Math.sqrt(r.next());
    const sprout = (SPROUT_SPAN * (i + r.next())) / count;
    const out: Vec3 = [cos(azimuth), 0, sin(azimuth)];
    const tilt = Math.min(shape.fan * u * crownShape(shape.angleProfile, u), 90) * DEG;
    const start = normalize(add(scale([0, 1, 0], cos(tilt)), scale(out, sin(tilt))));
    const length = shape.length * crownShape(shape.lengthProfile, u) * (1 + r.range(-shape.lengthVariation, shape.lengthVariation));
    const base = scale(out, shape.clumpRadius * u);
    stems.push(growStem(String(i), shape, r, base, start, length, sprout, corkscrews));
  }
  return stems;
}

/**
 * One Stem, grown like a branch from the ground: Twist, Bend and Arch (a pull down, spread over its Sections)
 * along its Sections, and the Stems' taper. A Corkscrew Stem's phase goes into `corkscrews`.
 */
function growStem(
  path: string,
  shape: StemsDefinition,
  r: Random,
  base: Vec3,
  start: Vec3,
  length: number,
  sprout: number,
  corkscrews: Map<string, CorkscrewAlong>,
): SkeletonBranch {
  const twisting = twistPath(shape, shape.sections, start, r.fork('twist'));
  const sections = twisting.sections;
  const pull: Vec3 = [0, (-shape.arch * ARCH_PER_STEM) / sections, 0];
  const step = length / sections;
  const courses: Vec3[] | null = twisting.spin ? [] : null;
  const points: SkeletonPoint[] = [];
  let course = start;
  let position = base;
  for (let s = 0; s <= sections; s++) {
    points.push({ position, radius: shape.radius * (1 + (shape.taper - 1) * (s / sections)) });
    if (s === sections) break;
    const wander: Vec3 | null = twisting.takesBend(s) ? [r.range(-1, 1), r.range(-1, 1), r.range(-1, 1)] : null;
    course = normalize(add(wander ? add(course, scale(wander, shape.bend)) : course, pull));
    courses?.push(course);
    position = add(position, scale(twisting.steer(course, (s + 0.5) / sections), step));
  }
  if (courses) corkscrews.set(path, (u) => twisting.corkscrewAt(courses[Math.min(Math.floor(u * sections), sections - 1)]!, u));
  const roll = twisting.roll(1);
  return { path, parent: null, level: 0, attach: 0, direction: start, points, sprout, ...(roll ? { roll } : {}) };
}
