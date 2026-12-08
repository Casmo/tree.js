import type { Vec3 } from './types';

/** A point on a Host surface found by a query, in the Climber's space. */
export interface SurfaceHit {
  point: Vec3;
  /** Unit normal of the surface there, turned to face the side the query came from. */
  normal: Vec3;
  /** Distance from the query point (the segment start for `hit`), metres. */
  distance: number;
}

/**
 * What a Climber's routing asks of its Host (ADR 0024): the Host's surfaces as pure queries, in the
 * Climber's own space. The Generator only sees this, so routing stays a pure function of the
 * Definition, the Seed and these answers: three.js objects are turned into one by `src/host`, and with
 * no Host a Climber routes over {@link GROUND}.
 */
export interface HostSurface {
  /** The nearest surface point within `maxDistance` of `point`, or null. */
  closest(point: Vec3, maxDistance: number): SurfaceHit | null;
  /** The first surface the segment `from` → `to` runs into, or null. */
  hit(from: Vec3, to: Vec3): SurfaceHit | null;
  /**
   * What a Climber copies where it clings to the Host Tree it Rides (ADR 0025): the Tree's Wind and Growth
   * at the surface point nearest `point` (within `maxDistance`), or null when that nearest surface is not
   * the ridden Tree's wood (a wall, another object) or there is none. Absent = the Host has no Tree to ride.
   */
  ride?(point: Vec3, maxDistance: number): RideSample | null;
}

/**
 * The Host Tree's per-vertex Wind and Growth at one point of its wood (ADR 0025), interpolated over the
 * triangle it lies on: a clinging Climber vertex copies these, so it sways and grows with its branch on the
 * GPU. Everything is in the Climber's space except `phase`, which is in the Tree's own space.
 */
export interface RideSample {
  /** The Tree's `aWind` there (trunk sway, branch sway, flutter = 0 on wood). */
  wind: Vec3;
  /** The base point its branch sprouts from (the Tree's `aOrigin`). */
  origin: Vec3;
  /** The branch's Growth window (`aGrowth.xy`). */
  window: [start: number, end: number];
  /** How far the surface moves in as the branch thins: the Tree's vertex normal × its radius (`aGrowth.z`). */
  thicken: Vec3;
  /** The point in the Tree's own space: the Tree's Wind phase varies with it, so the copy swings in step. */
  phase: Vec3;
}

/** The ground plane (y = 0) as a Host surface, seen from above: where a Climber with no Host spreads as ground cover. */
export const GROUND: HostSurface = {
  closest(point, maxDistance) {
    const distance = Math.abs(point[1]);
    return distance <= maxDistance ? { point: [point[0], 0, point[2]], normal: [0, point[1] < 0 ? -1 : 1, 0], distance } : null;
  },
  hit(from, to) {
    if (from[1] < 0 || to[1] >= 0) return null;
    const f = from[1] / (from[1] - to[1]);
    const point: Vec3 = [from[0] + (to[0] - from[0]) * f, 0, from[2] + (to[2] - from[2]) * f];
    const dx = point[0] - from[0];
    const dz = point[2] - from[2];
    return { point, normal: [0, 1, 0], distance: Math.sqrt(dx * dx + from[1] * from[1] + dz * dz) };
  },
};
