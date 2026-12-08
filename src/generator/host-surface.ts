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
