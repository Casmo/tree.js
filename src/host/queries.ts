// The Host queries over BVHs (ADR 0024), shared by the main thread (`hostSurface`) and the Re-route Worker
// (ADR 0030), so both answer every query alike. Imports three's core only ('three', which three-mesh-bvh
// imports too, not 'three/webgpu'): the Worker bundle then carries no renderer.
import { MeshBVH } from 'three-mesh-bvh';
import { BufferAttribute, BufferGeometry, DoubleSide, Matrix3, Matrix4, Ray, Triangle, Vector3 } from 'three';
import type { HostSurface, RideSample, SurfaceHit, Vec3 } from '../generator';

/** A part of a BatchedMesh's geometry: its index range (or its vertex range without an index). */
export interface GeometryRange {
  start: number;
  count: number;
  vertexStart: number;
  vertexCount: number;
}

/** One triangle set to query: a BVH and where it sits in the Climber's space. */
export interface Surface {
  bvh: MeshBVH;
  /** The ridden Host Tree's wood geometry (ADR 0025), to copy its Wind and Growth from; absent on every other surface. */
  rides?: BufferGeometry;
  /** Surface space → Climber space. */
  toClimber: Matrix4;
  /** Climber space → surface space. */
  toSurface: Matrix4;
  /** Turns surface normals into Climber space. */
  normals: Matrix3;
  /** The smallest scale of `toClimber` along its axes (to bound distances in surface space). */
  minScale: number;
}

/** A {@link Surface} for a BVH at `toClimber` (surface space -> Climber space). */
export function makeSurface(bvh: MeshBVH, toClimber: Matrix4, rides?: BufferGeometry): Surface {
  const e = toClimber.elements;
  const scales = [0, 4, 8].map((c) => Math.sqrt(e[c]! * e[c]! + e[c + 1]! * e[c + 1]! + e[c + 2]! * e[c + 2]!));
  return {
    bvh,
    toClimber,
    toSurface: toClimber.clone().invert(),
    normals: new Matrix3().getNormalMatrix(toClimber),
    minScale: Math.min(...scales),
    ...(rides && { rides }),
  };
}

/** The BVH of a geometry's positions and index (or of one range of them), on a private geometry (see {@link privateGeometry}). */
export function bvhOver(position: BufferAttribute, index: BufferAttribute | null, range?: GeometryRange): MeshBVH {
  return new MeshBVH(privateGeometry(position, index, range));
}

/**
 * A geometry of its own for a BVH: the source's positions (shared, read only) and a copy of its index (or
 * one made for a non-indexed geometry), limited to `range`. Building a BVH reorders its index; the copy
 * keeps the Host's own geometry untouched.
 */
function privateGeometry(
  position: BufferAttribute,
  index: BufferAttribute | null,
  range?: GeometryRange,
): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', position);
  let indices: Uint32Array;
  if (index) {
    const start = range?.start ?? 0;
    const count = range?.count ?? index.count;
    indices = new Uint32Array(count);
    for (let i = 0; i < count; i++) indices[i] = index.getX(start + i);
  } else {
    const start = range?.vertexStart ?? 0;
    const count = range?.vertexCount ?? position.count;
    indices = new Uint32Array(count - (count % 3));
    for (let i = 0; i < indices.length; i++) indices[i] = start + i;
  }
  geometry.setIndex(new BufferAttribute(indices, 1));
  return geometry;
}

const v = (x: Vector3): Vec3 => [x.x, x.y, x.z];

/**
 * What a Climber copies from its ridden Host Tree at `local` (a point of triangle `face` of the Tree's wood,
 * in the Tree's space), interpolated over the triangle's vertices: their Wind, Growth and the inward thinning,
 * with the branch's origin and window taken from the nearest corner (a branch's vertices share them).
 */
function rideSample(surface: Surface, wood: BufferGeometry, face: number, local: Vector3): RideSample {
  const index = surface.bvh.geometry.index!;
  const corners = [0, 1, 2].map((k) => index.getX(face * 3 + k));
  const position = wood.getAttribute('position');
  const triangle = new Triangle(...corners.map((c) => new Vector3().fromBufferAttribute(position, c)) as [Vector3, Vector3, Vector3]);
  const weights = triangle.getBarycoord(local, new Vector3()) ?? new Vector3(1, 0, 0);
  const w = [weights.x, weights.y, weights.z];
  const nearestCorner = corners[w.indexOf(Math.max(...w))]!;
  const read = (name: string, c: number) => {
    const a = wood.getAttribute(name);
    return [a.getX(c), a.getY(c), a.getZ(c)] as Vec3;
  };
  const blend = (value: (c: number) => Vec3): Vector3 =>
    corners.reduce((sum, c, k) => sum.add(new Vector3(...value(c)).multiplyScalar(w[k]!)), new Vector3());
  const growth = read('aGrowth', nearestCorner);
  const thicken = blend((c) => {
    const [nx, ny, nz] = read('normal', c);
    const radius = read('aGrowth', c)[2];
    return [nx * radius, ny * radius, nz * radius];
  });
  const linear = new Matrix3().setFromMatrix4(surface.toClimber);
  return {
    wind: v(blend((c) => read('aWind', c))),
    origin: v(new Vector3(...read('aOrigin', nearestCorner)).applyMatrix4(surface.toClimber)),
    window: [growth[0], growth[1]],
    thicken: v(thicken.applyMatrix3(linear)),
    phase: v(local),
  };
}
/** A face counts as facing a query point when the way to the point is within about 45° of its normal. */
const EDGE_FACING = 0.7;

/** The {@link HostSurface} queries over a set of surfaces, each answered in its own space by its BVH. */
export function surfaceQueries(surfaces: Surface[]): HostSurface {
  const local = new Vector3();
  const target = { point: new Vector3(), distance: 0, faceIndex: 0 };
  const triangle = new Triangle();
  const normal = new Vector3();
  const point = new Vector3();
  const query = new Vector3();
  const ray = new Ray();
  const end = new Vector3();
  const none = new Vector3();

  /** The face normal of triangle `face` of `bvh`, in Climber space, facing `toward` (a Climber-space direction). */
  const faceNormal = (surface: Surface, face: number, toward: Vector3): Vec3 => {
    const geometry = surface.bvh.geometry;
    const index = geometry.index!;
    const position = geometry.getAttribute('position');
    triangle.a.fromBufferAttribute(position, index.getX(face * 3));
    triangle.b.fromBufferAttribute(position, index.getX(face * 3 + 1));
    triangle.c.fromBufferAttribute(position, index.getX(face * 3 + 2));
    triangle.getNormal(normal).applyMatrix3(surface.normals).normalize();
    if (normal.dot(toward) < 0) normal.negate();
    return v(normal);
  };

  /** The nearest surface point within `maxDistance` of `at` (Climber space), with the surface and face it lies on. */
  const nearest = (at: Vec3, maxDistance: number): { hit: SurfaceHit; surface: Surface; face: number; local: Vector3 } | null => {
    query.set(at[0], at[1], at[2]);
    let best: { hit: SurfaceHit; surface: Surface; face: number; local: Vector3 } | null = null;
    let limit = maxDistance;
    for (const surface of surfaces) {
      if (surface.minScale <= 0) continue;
      local.copy(query).applyMatrix4(surface.toSurface);
      const found = surface.bvh.closestPointToPoint(local, target, 0, limit / surface.minScale);
      if (!found) continue;
      point.copy(found.point).applyMatrix4(surface.toClimber);
      const distance = point.distanceTo(query);
      if (distance > limit) continue;
      limit = distance;
      // Facing the query point; on the surface itself, the face's own side. Off a corner or an edge
      // (the face found does not face the point), the way out from the surface to the point.
      const out = end.copy(query).sub(point);
      let facing = faceNormal(surface, found.faceIndex, out.lengthSq() > 1e-12 ? out : none);
      if (distance > 1e-6 && out.dot(normal.fromArray(facing)) < EDGE_FACING * distance) facing = v(out.divideScalar(distance));
      best = { hit: { point: v(point), normal: facing, distance }, surface, face: found.faceIndex, local: found.point.clone() };
    }
    return best;
  };

  return {
    closest(at, maxDistance) {
      return nearest(at, maxDistance)?.hit ?? null;
    },
    ride(at, maxDistance) {
      const found = nearest(at, maxDistance);
      return found?.surface.rides ? rideSample(found.surface, found.surface.rides, found.face, found.local) : null;
    },
    hit(from, to) {
      query.set(from[0], from[1], from[2]);
      end.set(to[0], to[1], to[2]);
      const length = query.distanceTo(end);
      if (length < 1e-9) return null;
      let best: SurfaceHit | null = null;
      let limit = length;
      for (const surface of surfaces) {
        ray.origin.copy(query).applyMatrix4(surface.toSurface);
        const far = local.copy(end).applyMatrix4(surface.toSurface);
        ray.direction.copy(far).sub(ray.origin);
        const span = ray.direction.length();
        if (span < 1e-12) continue;
        ray.direction.divideScalar(span);
        const found = surface.bvh.raycastFirst(ray, DoubleSide, 0, span);
        if (!found) continue;
        point.copy(found.point).applyMatrix4(surface.toClimber);
        const distance = point.distanceTo(query);
        if (distance > limit) continue;
        limit = distance;
        const back = new Vector3().copy(query).sub(end);
        best = { point: v(point), normal: faceNormal(surface, found.faceIndex!, back), distance };
      }
      return best;
    },
  };
}
