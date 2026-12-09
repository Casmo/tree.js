// Geometry for the viewport Sculpt tools, on the tree's skeleton (tree space): which branch a point on
// the mesh belongs to, which leaf-bearing branches a brush reaches, and the turn a drag makes. On a Climber
// (Climber space): the point on a Strand nearest a point on the mesh, and where a Move of a free part turns.
import { Quaternion, Vector3 } from 'three/webgpu';
import type { ClimberStrand, SkeletonBranch, Vec3 } from '@casmo/tree.js';
import type { MoveDelta } from './sculpts';

const a = new Vector3();
const b = new Vector3();
const p = new Vector3();
const closest = new Vector3();

/** Distance from `point` to the centre line of `branch`, and the branch radius there. */
function distanceToBranch(branch: SkeletonBranch, point: Vec3): { distance: number; radius: number } {
  p.set(...point);
  let best = { distance: Infinity, radius: 0 };
  const { points } = branch;
  for (let i = 0; i < Math.max(1, points.length - 1); i++) {
    const start = points[i]!;
    const end = points[Math.min(i + 1, points.length - 1)]!;
    a.set(...start.position);
    b.set(...end.position).sub(a);
    const lengthSq = b.lengthSq();
    const t = lengthSq > 0 ? Math.min(1, Math.max(0, p.clone().sub(a).dot(b) / lengthSq)) : 0;
    closest.copy(a).addScaledVector(b, t);
    const distance = closest.distanceTo(p);
    if (distance < best.distance) best = { distance, radius: start.radius + (end.radius - start.radius) * t };
  }
  return best;
}

/** How far `point` is from the bark of `branch`. */
function barkGap(branch: SkeletonBranch, point: Vec3): number {
  const { distance, radius } = distanceToBranch(branch, point);
  return Math.abs(distance - radius);
}

/**
 * The path of the branch whose bark is nearest to `point` (e.g. a raycast hit on the wood), or null.
 * Roots cannot be Sculpted (ADR 0007): when the bark of one of `roots` is nearer than any branch's,
 * nothing is picked, so a click on a Root never selects (and moves or deletes) its whole Stem.
 */
export function nearestBranch(branches: readonly SkeletonBranch[], point: Vec3, roots: readonly SkeletonBranch[] = []): string | null {
  let best: { path: string; gap: number } | null = null;
  for (const branch of branches) {
    const gap = barkGap(branch, point);
    if (!best || gap < best.gap) best = { path: branch.path, gap };
  }
  if (best && roots.some((root) => barkGap(root, point) < best.gap)) return null;
  return best?.path ?? null;
}

/**
 * The leaf-bearing branches (level `leafLevel`: the outermost one) that come within `radius` of
 * `point`: the branches a leaf brush stroke at `point` paints.
 */
export function brushBranches(branches: readonly SkeletonBranch[], leafLevel: number, point: Vec3, radius: number): string[] {
  return branches.filter((branch) => branch.level === leafLevel && distanceToBranch(branch, point).distance <= radius).map((b) => b.path);
}

/**
 * The move made by dragging the point `from` of a branch to `to`, turning about the branch `base`.
 * With `stretch` the branch also scales by how much farther from the base the point now is.
 */
export function dragTurn(base: Vec3, from: Vec3, to: Vec3, stretch: boolean): MoveDelta {
  const origin = new Vector3(...base);
  const start = new Vector3(...from).sub(origin);
  const end = new Vector3(...to).sub(origin);
  if (start.lengthSq() === 0 || end.lengthSq() === 0) return { rotation: [0, 0, 0, 1], scale: 1 };
  const rotation = new Quaternion().setFromUnitVectors(start.clone().normalize(), end.clone().normalize());
  return { rotation: rotation.toArray() as MoveDelta['rotation'], scale: stretch ? end.length() / start.length() : 1 };
}

/** A point on a Strand: its id and the distance along it from its own start, metres. */
export interface StrandPoint {
  strand: string;
  distance: number;
}

/** The point on the Strands nearest `point` (e.g. a raycast hit on a Climber), or null when there are none. */
export function nearestStrandPoint(strands: readonly ClimberStrand[], point: Vec3): StrandPoint | null {
  p.set(...point);
  let best: (StrandPoint & { gap: number }) | null = null;
  for (const strand of strands) {
    const { nodes } = strand;
    for (let i = 0; i + 1 < nodes.length; i++) {
      const start = nodes[i]!;
      const end = nodes[i + 1]!;
      a.set(...start.position);
      b.set(...end.position).sub(a);
      const lengthSq = b.lengthSq();
      const t = lengthSq > 0 ? Math.min(1, Math.max(0, p.clone().sub(a).dot(b) / lengthSq)) : 0;
      const gap = closest.copy(a).addScaledVector(b, t).distanceTo(p);
      if (!best || gap < best.gap) best = { strand: strand.id, distance: start.distance + (end.distance - start.distance) * t - nodes[0]!.distance, gap };
    }
  }
  return best && { strand: best.strand, distance: best.distance };
}

/** True where a Strand holds (clings, or is tied in at a point): a Move never turns that. */
const holds = (node: ClimberStrand['nodes'][number]) => node.normal !== null || node.free === 0;

/**
 * Where a Move at `distance` along `strand` turns its free part (ADR 0031, as the Sculpt pass does): the last
 * node before the free part, which holds. Null where the Move would be Dormant: the point holds (a clinging part
 * is never moved), or something it would move holds on further on (the Strand, or a Side Strand off that part).
 */
export function strandPivot(strands: readonly ClimberStrand[], strand: ClimberStrand, distance: number): Vec3 | null {
  const { nodes } = strand;
  const at = nodes[0]!.distance + distance;
  const point = nodes.findIndex((node) => node.distance >= at - 1e-9);
  if (point < 0 || holds(nodes[point]!)) return null;
  let pivot = point;
  while (pivot > 0 && !holds(nodes[pivot - 1]!)) pivot--;
  pivot = Math.max(pivot - 1, 0);
  if (nodes.slice(pivot + 1).some(holds)) return null;
  const from = nodes[pivot]!.distance;
  const sides = strands.filter((s) => s.parent === strand.id && s.nodes[0]!.distance > from + 1e-9);
  if (sides.some((side) => side.nodes.slice(1).some(holds))) return null;
  return nodes[pivot]!.position;
}
