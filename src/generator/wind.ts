import type { RideSample } from './host-surface';
import type { GeometryBuffers, SkeletonBranch } from './types';

/**
 * Wind weights (ticket #8). Every vertex carries `aWind` = (trunk sway, branch sway, leaf flutter),
 * each 0..1, which the Wind TSL node scales by the Definition's Wind response and the scene Wind.
 *
 * - trunk sway: (height / trunk height)², clamped: the trunk bends from the ground and carries
 *   everything above it.
 * - branch sway: 0 on the trunk (a Shrub's Stems sway like a branch level, from 0 at the ground); along a branch of level L it rises by 1/levels from the value its
 *   parent has at the attach point, so joints never tear and the outermost twigs reach up to 1.
 * - leaf flutter: 0 on wood; along a leaf from 0 at its base to 1 at its tip. A raceme's pendulum swing
 *   is the same channel negated: 0 at its stalk to −1 at its tip.
 */
export interface PartSway {
  /** Branch sway at the base of the part. */
  base: number;
  /** Branch sway gained from the base (along = 0) to the tip (along = 1). */
  gain: number;
  /** True for leaves: leaf flutter = along. */
  flutter: boolean;
  /**
   * True for a raceme (ADR 0026): it swings like a pendulum, written as a negative `aWind.z` (−along), which
   * the Wind reads as a swing along the Wind rather than a flutter along the normal. Absent = false.
   */
  pendulum?: boolean;
  /**
   * A riding Climber's part (ADR 0025): the Host Tree's Wind and Growth where it clings, which it sways and
   * grows with besides its own. Absent or null = it rides nothing.
   */
  ride?: RideSample | null;
}

export const NO_SWAY: PartSway = { base: 0, gain: 0, flutter: false };

/**
 * Branch sway of every branch (by path). `branches` must be ordered parents first (the skeleton is).
 * With `swayingStems` (a Shrub, ADR 0027) the Stems sway like one more branch level, from 0 at the
 * ground: every level then gains 1 / (levels + 1). Without it a Stem is a trunk and has no branch sway.
 */
export function branchSway(branches: SkeletonBranch[], levels: number, swayingStems = false): Map<string, PartSway> {
  const steps = swayingStems ? levels + 1 : levels;
  const gain = steps > 0 ? 1 / steps : 0;
  const out = new Map<string, PartSway>();
  for (const branch of branches) {
    if (branch.parent === null) {
      out.set(branch.path, swayingStems ? { base: 0, gain, flutter: false } : NO_SWAY);
      continue;
    }
    const parent = out.get(branch.parent)!;
    out.set(branch.path, { base: parent.base + parent.gain * branch.attach, gain, flutter: false });
  }
  return out;
}

/** The sway of a leaf: its branch's sway at the attach point, plus flutter. */
export function leafSway(branch: PartSway, attach: number): PartSway {
  return { base: branch.base + branch.gain * attach, gain: 0, flutter: true };
}

/** The sway of each leaf (parallel to `leaves`) on branches swaying by `branchSway` (by path). */
export function leafSways(leaves: readonly { branch: string; attach: number }[], branchSway: ReadonlyMap<string, PartSway>): PartSway[] {
  return leaves.map((leaf) => leafSway(branchSway.get(leaf.branch) ?? NO_SWAY, leaf.attach));
}

/** The sway of each Fruit (parallel to `fruit`): its twig's branch sway where it hangs, no flutter. */
export function fruitSways(fruit: readonly { branch: string; attach: number }[], branchSway: ReadonlyMap<string, PartSway>): PartSway[] {
  return fruit.map((f) => {
    const twig = branchSway.get(f.branch) ?? NO_SWAY;
    return { base: twig.base + twig.gain * f.attach, gain: 0, flutter: false };
  });
}

/** A leaf's sway when nothing else is known: no branch sway, only flutter. */
export const LEAF_FLUTTER: PartSway = { base: 0, gain: 0, flutter: true };

/** Fills the trunk-sway channel (x of `aWind`) from each vertex's height. */
export function writeTrunkSway(buffers: GeometryBuffers, trunkHeight: number): void {
  const aWind = buffers.attributes.aWind.array;
  const count = buffers.positions.length / 3;
  for (let v = 0; v < count; v++) {
    const h = Math.min(Math.max(buffers.positions[v * 3 + 1]! / Math.max(trunkHeight, 1e-6), 0), 1);
    aWind[v * 3] = h * h;
  }
}
