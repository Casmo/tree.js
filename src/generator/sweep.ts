import { cos, sin } from '../math';
import type { SweepSettings } from '../definition';
import type { Random } from '../random';
import type { Vec3 } from './types';
import { add, cross, dot, length, normalize, perpendicular, scale, sub } from './vec';

/** Sweeps while `sweeps` is absent: one long curve. */
export const DEFAULT_SWEEPS = 1;
/** How far `sweep` = 1 turns a Stem or branch off its course where it leans out most, radians (70°). */
const SWEEP_ANGLE = (70 * Math.PI) / 180;
/** How far past its last curve a Sweep goes on, as a fraction of a curve: from there it comes about halfway back. */
const RETURN = 0.515;
/** Seed range of the side each next curve goes to: ± this around straight back, radians, so the path is never flat. */
const SWEEP_ROUND = Math.PI / 6;

/** What a Sweep is drawn on: a Stem curves to any side and gets more Sections, because it is thick and long. */
type Swept = 'stem' | 'branch';
/** Sections a Sweep needs: for its first curve, and for every curve after it. */
const SECTIONS = { stem: { first: 8, next: 4 }, branch: { first: 5, next: 4 } } as const;

/** How far a swept Stem's extra Root Flare rings stay clear of its joints, as a fraction of its length: closer, two rings that tilt differently would cut through each other. */
const SWEPT_CLEAR = 0.05;

/** The {@link SWEPT_CLEAR} of a trunk for its mesh sweep; nothing without Sweep, so other trunks keep every ring. */
export const flareClearance = ({ sweep }: SweepSettings): { clear?: number } => (sweep ? { clear: SWEPT_CLEAR } : {});

/** The Sections a Stem or branch is built with for its Sweep to be smooth: at least 8 on a Stem and 5 on a branch, 4 more per further curve. */
export function sweptSections(sections: number, { sweep, sweeps = DEFAULT_SWEEPS }: SweepSettings, part: Swept): number {
  if (!sweep) return sections;
  const { first, next } = SECTIONS[part];
  return Math.max(sections, first + next * (sweeps - 1));
}

/**
 * The Sweep of one Stem or branch starting in the unit direction `start` (ADR 0045): `sweeps` long, smooth curves,
 * each to about the other side, and then about halfway back. Gives the direction to grow in at fraction `u` (0..1) of
 * the length for the unit `course` there (where it heads without Sweep: its start, Bend and Gravity).
 *
 * `random` must be the part's own `fork('sweep')`, so a Sweep never shifts another draw (ADR 0003). A Stem goes to any
 * side; a branch first sideways and a little up, so what grows on it stays level and does not dive into the branch below.
 */
export function sweepPath({ sweep, sweeps = DEFAULT_SWEEPS }: SweepSettings, start: Vec3, random: Random, part: Swept): (course: Vec3, u: number) => Vec3 {
  if (!sweep) return (course) => course;
  const pick = random.range(0, Math.PI * 2);
  let first: Vec3;
  if (part === 'stem') {
    const a = perpendicular(start);
    first = add(scale(a, cos(pick)), scale(cross(start, a), sin(pick)));
  } else {
    const level = cross(start, [0, 1, 0]);
    const side = length(level) > 1e-6 ? normalize(level) : perpendicular(start);
    first = normalize(add(scale(side, pick < Math.PI ? 1 : -1), scale(cross(side, start), 0.5)));
  }
  // The side of every curve and, last, of the way back, all across `start`.
  const across = cross(start, first);
  const sides: Vec3[] = [first];
  let azimuth = 0;
  for (let i = 0; i < sweeps; i++) {
    azimuth += Math.PI + random.range(-SWEEP_ROUND, SWEEP_ROUND);
    sides.push(add(scale(first, cos(azimuth)), scale(across, sin(azimuth))));
  }

  return (course, u) => {
    const along = Math.min(Math.max(u, 0), 1) * (sweeps + RETURN);
    const curve = Math.min(Math.floor(along), sweeps);
    // Out and back within each curve: 0 where one hands over to the next, so the path has no kinks.
    const angle = sweep * SWEEP_ANGLE * sin(Math.PI * (along - curve));
    const side = sub(sides[curve]!, scale(course, dot(sides[curve]!, course)));
    const size = length(side);
    if (size < 1e-9) return course;
    return normalize(add(scale(course, cos(angle)), scale(side, sin(angle) / size)));
  };
}
