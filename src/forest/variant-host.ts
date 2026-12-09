// The Host of a Dressed Variant's Climber (ADR 0032): the Variant's own wood, in Variant-local space. A
// Forest never loads three-mesh-bvh (ADR 0024): the wood is one static mesh queried a few thousand times
// once, so a uniform grid of its triangles does. Answers as `src/host` does for a ridden Host Tree.
import { Ray, Triangle, Vector3 } from 'three/webgpu';
import type { GeometryBuffers, HostSurface, RideSample, SurfaceHit, Vec3 } from '../generator';

/** About this many grid cells along the longest side of the wood's bounds. */
const CELLS = 48;
/** A face counts as facing a query point when the way to the point is within about 45° of its normal (as `src/host`). */
const EDGE_FACING = 0.7;

/**
 * The wood of a Variant (`GeometryBuffers` of its Full level) as the Host Tree its Dressed Climber Rides:
 * `closest`, `hit` and `ride` over the wood's triangles, in the Variant's own space (the Climber is routed
 * there, at the Variant's base). `ride` also gives the branch level clung to (`aLevel`), so the Light level
 * can leave out the parts on wood it drops.
 */
export function variantHost(wood: GeometryBuffers): HostSurface | undefined {
  const { positions, indices } = wood;
  const triangles = indices.length / 3;
  if (triangles === 0) return undefined;

  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i += 3) {
    for (let c = 0; c < 3; c++) {
      min[c] = Math.min(min[c]!, positions[i + c]!);
      max[c] = Math.max(max[c]!, positions[i + c]!);
    }
  }
  const cell = Math.max(Math.max(max[0]! - min[0]!, max[1]! - min[1]!, max[2]! - min[2]!) / CELLS, 1e-3);
  const dims = [0, 1, 2].map((c) => Math.max(1, Math.ceil((max[c]! - min[c]!) / cell) + 1));
  const cellOf = (value: number, c: number) => Math.min(Math.max(Math.floor((value - min[c]!) / cell), 0), dims[c]! - 1);
  const key = (x: number, y: number, z: number) => (x * dims[1]! + y) * dims[2]! + z;

  // Each triangle in every cell its bounds overlap, and its bounds (for pruning).
  const grid = new Map<number, number[]>();
  const bounds = new Float32Array(triangles * 6);
  const corner = (t: number, k: number) => indices[t * 3 + k]! * 3;
  for (let t = 0; t < triangles; t++) {
    for (let c = 0; c < 3; c++) {
      const values = [0, 1, 2].map((k) => positions[corner(t, k) + c]!);
      bounds[t * 6 + c] = Math.min(...values);
      bounds[t * 6 + 3 + c] = Math.max(...values);
    }
    const lo = [0, 1, 2].map((c) => cellOf(bounds[t * 6 + c]!, c));
    const hi = [0, 1, 2].map((c) => cellOf(bounds[t * 6 + 3 + c]!, c));
    for (let x = lo[0]!; x <= hi[0]!; x++) {
      for (let y = lo[1]!; y <= hi[1]!; y++) {
        for (let z = lo[2]!; z <= hi[2]!; z++) {
          const k = key(x, y, z);
          const list = grid.get(k);
          if (list) list.push(t);
          else grid.set(k, [t]);
        }
      }
    }
  }

  // Every triangle in the cells overlapping a box, each once.
  const seen = new Uint32Array(triangles);
  let stamp = 0;
  const near = (lo: Vec3, hi: Vec3, visit: (t: number) => void) => {
    stamp++;
    const a = [0, 1, 2].map((c) => cellOf(lo[c]!, c));
    const b = [0, 1, 2].map((c) => cellOf(hi[c]!, c));
    for (let x = a[0]!; x <= b[0]!; x++) {
      for (let y = a[1]!; y <= b[1]!; y++) {
        for (let z = a[2]!; z <= b[2]!; z++) {
          for (const t of grid.get(key(x, y, z)) ?? []) {
            if (seen[t] === stamp) continue;
            seen[t] = stamp;
            visit(t);
          }
        }
      }
    }
  };
  const outside = (lo: Vec3, hi: Vec3) => [0, 1, 2].some((c) => hi[c]! < min[c]! || lo[c]! > max[c]!);
  /** Distance from `p` to triangle `t`'s bounds (0 inside). */
  const boxDistance = (t: number, p: Vector3) => {
    const o = t * 6;
    const dx = Math.max(bounds[o]! - p.x, 0, p.x - bounds[o + 3]!);
    const dy = Math.max(bounds[o + 1]! - p.y, 0, p.y - bounds[o + 4]!);
    const dz = Math.max(bounds[o + 2]! - p.z, 0, p.z - bounds[o + 5]!);
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  };

  const triangle = new Triangle();
  const load = (t: number) => {
    triangle.a.fromArray(positions, corner(t, 0));
    triangle.b.fromArray(positions, corner(t, 1));
    triangle.c.fromArray(positions, corner(t, 2));
    return triangle;
  };
  const normal = new Vector3();
  /** Triangle `t`'s face normal, facing `toward`. */
  const faceNormal = (t: number, toward: Vector3): Vec3 => {
    load(t).getNormal(normal);
    if (normal.dot(toward) < 0) normal.negate();
    return [normal.x, normal.y, normal.z];
  };

  const query = new Vector3();
  const point = new Vector3();
  const out = new Vector3();
  const none = new Vector3();
  const nearest = (at: Vec3, maxDistance: number): { hit: SurfaceHit; face: number; point: Vector3 } | null => {
    if (!(maxDistance >= 0)) return null;
    const lo: Vec3 = [at[0] - maxDistance, at[1] - maxDistance, at[2] - maxDistance];
    const hi: Vec3 = [at[0] + maxDistance, at[1] + maxDistance, at[2] + maxDistance];
    if (outside(lo, hi)) return null;
    query.set(at[0], at[1], at[2]);
    let limit = maxDistance;
    let face = -1;
    const best = new Vector3();
    near(lo, hi, (t) => {
      if (boxDistance(t, query) > limit) return;
      load(t).closestPointToPoint(query, point);
      const distance = point.distanceTo(query);
      if (distance > limit) return;
      limit = distance;
      face = t;
      best.copy(point);
    });
    if (face < 0) return null;
    // Facing the query point; off a corner or an edge, the way out from the surface to the point (as `src/host`).
    out.copy(query).sub(best);
    let facing = faceNormal(face, out.lengthSq() > 1e-12 ? out : none);
    if (limit > 1e-6 && out.dot(normal.fromArray(facing)) < EDGE_FACING * limit) facing = [out.x / limit, out.y / limit, out.z / limit];
    return { hit: { point: [best.x, best.y, best.z], normal: facing, distance: limit }, face, point: best };
  };

  const ray = new Ray();
  const end = new Vector3();
  const back = new Vector3();
  const found = new Vector3();
  return {
    closest: (at, maxDistance) => nearest(at, maxDistance)?.hit ?? null,
    hit(from, to) {
      query.set(from[0], from[1], from[2]);
      end.set(to[0], to[1], to[2]);
      const length = query.distanceTo(end);
      if (length < 1e-9) return null;
      const lo: Vec3 = [Math.min(from[0], to[0]), Math.min(from[1], to[1]), Math.min(from[2], to[2])];
      const hi: Vec3 = [Math.max(from[0], to[0]), Math.max(from[1], to[1]), Math.max(from[2], to[2])];
      if (outside(lo, hi)) return null;
      ray.origin.copy(query);
      ray.direction.copy(end).sub(query).divideScalar(length);
      back.copy(query).sub(end);
      let limit = length;
      let best: SurfaceHit | null = null;
      near(lo, hi, (t) => {
        const tri = load(t);
        if (!ray.intersectTriangle(tri.a, tri.b, tri.c, false, found)) return;
        const distance = found.distanceTo(query);
        if (distance > limit) return;
        limit = distance;
        best = { point: [found.x, found.y, found.z], normal: faceNormal(t, back), distance };
      });
      return best;
    },
    ride(at, maxDistance) {
      const hit = nearest(at, maxDistance);
      return hit ? rideSample(wood, hit.face, hit.point) : null;
    },
  };
}

/**
 * What a Climber copies from the Variant's wood at `local` (a point of triangle `face`), as `src/host`
 * does for a ridden Host Tree: Wind and the inward thinning interpolated over the triangle, the branch's
 * origin, window and level from the nearest corner. Variant space is the Climber's: no transform.
 */
function rideSample(wood: GeometryBuffers, face: number, local: Vector3): RideSample {
  const corners = [0, 1, 2].map((k) => wood.indices[face * 3 + k]!);
  const at = (c: number) => new Vector3().fromArray(wood.positions, c * 3);
  const weights = new Triangle(at(corners[0]!), at(corners[1]!), at(corners[2]!)).getBarycoord(local, new Vector3()) ?? new Vector3(1, 0, 0);
  const w = [weights.x, weights.y, weights.z];
  const nearestCorner = corners[w.indexOf(Math.max(...w))]!;
  const read = (name: string, c: number): Vec3 => {
    const { array, itemSize } = wood.attributes[name]!;
    return [array[c * itemSize]!, array[c * itemSize + 1]!, array[c * itemSize + 2]!];
  };
  const blend = (value: (c: number) => Vec3): Vec3 => {
    const sum: Vec3 = [0, 0, 0];
    corners.forEach((c, k) => value(c).forEach((v, i) => (sum[i] = sum[i]! + v * w[k]!)));
    return sum;
  };
  const growth = read('aGrowth', nearestCorner);
  return {
    wind: blend((c) => read('aWind', c)),
    origin: read('aOrigin', nearestCorner),
    window: [growth[0], growth[1]],
    thicken: blend((c) => {
      const radius = read('aGrowth', c)[2];
      return [wood.normals[c * 3]! * radius, wood.normals[c * 3 + 1]! * radius, wood.normals[c * 3 + 2]! * radius];
    }),
    phase: [local.x, local.y, local.z],
    level: wood.attributes.aLevel!.array[nearestCorner]!,
  };
}
