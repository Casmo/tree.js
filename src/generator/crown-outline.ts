// Crown Outline (GLOSSARY, ADR 0043): fits the length of every branch to one shape for the whole crown, so its twigs
// (and the leaves on them) end on that shape. Lengths only: angles, bends, paths and random draws stay as they are.
import type { BranchLevelDefinition, CrownOutlineDefinition } from '../definition';
import { tipBranchesOf } from '../definition';
import { sampleTrack } from '../season/profile';
import type { SkeletonPoint, Vec3 } from './types';
import { add, scale, sub } from './vec';

/** How much shorter or longer than its own length the outline may make a branch. */
const MIN_FIT = 0.35;
const MAX_FIT = 1.6;
/** Steps in which the way from a branch's start to the outline is searched, then halvings of the step it lies in. */
const STEPS = 24;
const HALVINGS = 6;
/** The share of a level's length that counts as reach when its branches only grow sideways (no Tip Branch carries on). */
const SIDE_REACH = 0.5;

/** Fits the points of a branch of `level` (0 = the first branch level), grown from `points[0]`, to the outline. */
export type FitToOutline = (points: SkeletonPoint[], level: number) => SkeletonPoint[];

/**
 * The fitting for a Tree whose tallest Stem came out `stature` times its Definition's length: the outline is that much
 * larger too, so a Seed's tall trees stay tall. A branch heads for the point where its straight line leaves the outline;
 * all but the last level stop short of it, by what the levels after them still add.
 */
export function fitToOutline(outline: CrownOutlineDefinition, levels: readonly BranchLevelDefinition[], stature: number): FitToOutline {
  const height = outline.height * stature;
  const radius = outline.radius * stature;
  // 1 + the reach of the deeper levels, as a multiple of a branch's own length.
  const reach: number[] = [];
  for (let i = levels.length - 1; i >= 0; i--) {
    const next = levels[i + 1];
    const onward = next ? next.length * (next.lengthProfile ? sampleTrack(next.lengthProfile, 1) : 1) * reach[i + 1]! : 0;
    reach[i] = 1 + onward * (next && tipBranchesOf(next) === 0 ? SIDE_REACH : 1);
  }
  const inside = ([x, y, z]: Vec3): boolean => {
    const t = y / height;
    if (t < 0 || t > 1) return false;
    const r = radius * sampleTrack(outline.profile, t);
    return x * x + z * z < r * r;
  };

  return (points, level) => {
    const from = points[0]!.position;
    // Where the branch and what grows on from its tip would end at its own length.
    const whole = scale(sub(points[points.length - 1]!.position, from), reach[level]!);
    const at = (fit: number) => inside(add(from, scale(whole, fit)));
    let fit = MIN_FIT;
    if (at(MIN_FIT)) {
      const step = (MAX_FIT - MIN_FIT) / STEPS;
      while (fit < MAX_FIT && at(fit + step)) fit += step;
      if (fit < MAX_FIT) for (let i = 0, half = step / 2; i < HALVINGS; i++, half /= 2) if (at(fit + half)) fit += half;
    }
    const factor = 1 + (Math.min(fit, MAX_FIT) - 1) * outline.strength;
    return points.map((p) => ({ ...p, position: add(from, scale(sub(p.position, from), factor)) }));
  };
}
