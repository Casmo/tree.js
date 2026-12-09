// The only module that loads three-mesh-bvh (ADR 0024; research #184): imported by name, never patching
// three's prototypes, and reached only from a Climber's createPlant. The Generator, Forest, Light level,
// bake, Styles and Species never import it.
import { MeshBVH } from 'three-mesh-bvh';
import {
  BatchedMesh,
  Box3,
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  InstancedMesh,
  Matrix3,
  Matrix4,
  Mesh,
  Object3D,
  Ray,
  SkinnedMesh,
  type SphereGeometry,
  Triangle,
  Vector3,
  type Vector3Like,
} from 'three/webgpu';
import type { ClearZone, HostPoint, HostSurface, RideSample, SurfaceHit, Vec3 } from '../generator';
import type { AttachmentPoint } from './points';

/**
 * A Climber's Host (ADR 0024): what the app gives each Climber to grow over, at `createPlant`. It is never
 * part of the Plant Definition, and the Climber never adds, moves or alters it.
 */
export interface Host {
  /**
   * Any three.js objects, walked for meshes (Mesh, InstancedMesh, BatchedMesh, SkinnedMesh and groups of
   * them). Invisible objects count, so a light collision proxy can stand in for a heavy render mesh. A
   * tree.js Plant is climbed on its wood only; Climbers (other ones and the Climber itself) are ignored.
   */
  objects?: readonly Object3D[];
  /**
   * Attachment Points: named places that attract nearby Strands to cling there (see
   * {@link attachmentPointsFrom}). With points and no surfaces, Strands are strung through the air between them.
   */
  points?: readonly AttachmentPoint[];
  /**
   * Clear Zones (ADR 0031): any Object3Ds (invisible proxies too), read by their world bounds, a box (or a
   * sphere for a sphere geometry). A Strand stops where it would enter one, as if pruned.
   */
  clear?: readonly Object3D[];
}

/** What routing reads of a Host, in the Climber's space (see {@link hostSurface}). */
export interface HostContext {
  host?: HostSurface;
  points?: HostPoint[];
  clear?: ClearZone[];
}

/**
 * Everything routing reads of a Host, in the space of `climber` (or in world space without one, as at
 * createPlant): its surfaces, its Attachment Points and its Clear Zones. Nothing is written to any object.
 */
export function hostContext(host: Host | undefined, climber?: Object3D): HostContext {
  const context: HostContext = {};
  const surface = hostSurface(host, climber);
  if (surface) context.host = surface;
  const points = hostPoints(host, climber);
  if (points) context.points = points;
  const toClimber = climber ? worldMatrix(climber).invert() : new Matrix4();
  const zones = (host?.clear ?? []).flatMap((object) => clearZone(object, toClimber) ?? []);
  if (zones.length) context.clear = zones;
  return context;
}

/** A Host's Attachment Points in the space of `climber` (world space without one), or undefined without any. */
export function hostPoints(host: Host | undefined, climber?: Object3D): HostPoint[] | undefined {
  if (!host?.points?.length) return undefined;
  const toClimber = climber ? worldMatrix(climber).invert() : new Matrix4();
  return host.points.map((point) => attachmentPoint(point, toClimber, climber));
}

/** An Attachment Point in Climber space: local to its object, or else in the Climber's parent space. */
function attachmentPoint(point: AttachmentPoint, toClimber: Matrix4, climber: Object3D | undefined): HostPoint {
  const { position } = point;
  const local = Array.isArray(position) ? new Vector3(position[0], position[1], position[2]) : new Vector3().copy(position as Vector3Like);
  const space = point.object ? worldMatrix(point.object) : climber?.parent ? worldMatrix(climber.parent) : new Matrix4();
  return { name: point.name, position: v(local.applyMatrix4(space).applyMatrix4(toClimber)) };
}

/**
 * A Clear Zone from an object's world bounds: a sphere when it is one sphere-geometry mesh, else the
 * world box round all its meshes (null when it has none), turned into the Climber's space.
 */
function clearZone(object: Object3D, toClimber: Matrix4): ClearZone | null {
  const meshes: { mesh: Mesh; world: Matrix4 }[] = [];
  const visit = (o: Object3D, parentWorld: Matrix4) => {
    const world = new Matrix4().multiplyMatrices(parentWorld, localMatrix(o));
    if (o instanceof Mesh) meshes.push({ mesh: o, world });
    for (const child of o.children) visit(child, world);
  };
  visit(object, object.parent ? worldMatrix(object.parent) : new Matrix4());
  if (meshes.length === 0) return null;
  const sphere = meshes.length === 1 && (meshes[0]!.mesh.geometry as SphereGeometry).type === 'SphereGeometry';
  if (sphere) {
    const { mesh, world } = meshes[0]!;
    const toZone = new Matrix4().multiplyMatrices(toClimber, world);
    const radius = (mesh.geometry as SphereGeometry).parameters.radius * toZone.getMaxScaleOnAxis();
    return { shape: 'sphere', center: v(new Vector3().setFromMatrixPosition(toZone)), radius };
  }
  const box = new Box3();
  for (const { mesh, world } of meshes) {
    const geometry = mesh.geometry as BufferGeometry;
    const bounds = geometry.boundingBox?.clone() ?? new Box3().setFromBufferAttribute(geometry.getAttribute('position') as BufferAttribute);
    box.union(bounds.applyMatrix4(world));
  }
  // The box is in world space: the Climber's space reaches it by the Climber's world matrix.
  return { shape: 'box', min: v(box.min), max: v(box.max), toZone: toClimber.clone().invert().elements };
}

/** One triangle set to query: a BVH and where it sits in the Climber's space. */
interface Surface {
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

/**
 * One BVH per BufferGeometry (per geometry and range for a BatchedMesh), built on a private copy of its index,
 * for the positions and index as they are (their identity and version): a geometry edited (and flagged with
 * `needsUpdate`) gets a new one.
 */
const BVHS = new WeakMap<BufferGeometry, { key: string; byRange: Map<string, MeshBVH> }>();

/** Drops the BVHs of a geometry, for one edited in place without a version change (`hostChanged(object)`). */
export function forgetBvhs(geometry: BufferGeometry): void {
  BVHS.delete(geometry);
}

/** The ids the BVH cache gives attributes (to tell a swapped attribute from an edited one). */
const ATTRIBUTE_IDS = new WeakMap<object, number>();
let nextAttribute = 1;
function versionOf(geometry: BufferGeometry): string {
  const id = (a: object) => {
    let n = ATTRIBUTE_IDS.get(a);
    if (n === undefined) ATTRIBUTE_IDS.set(a, (n = nextAttribute++));
    return n;
  };
  const position = geometry.getAttribute('position') as BufferAttribute;
  const index = geometry.index;
  return `${id(position)}:${position.version}:${index ? `${id(index)}:${index.version}` : ''}`;
}

/**
 * The surfaces of a Host, as a {@link HostSurface} in the space of `climber` (its world matrix as it is
 * now, from its own and its parents' transforms; nothing is written to any object), or in world space
 * without one (a Climber at the origin, as at createPlant). `climber` itself is never a surface. Returns undefined
 * when the Host has no surfaces to climb (no objects, or none with meshes): the Climber then spreads as
 * ground cover.
 */
export function hostSurface(host: Host | undefined, climber?: Object3D): HostSurface | undefined {
  const toClimberSpace = climber ? worldMatrix(climber).invert() : new Matrix4();
  const surfaces: Surface[] = [];
  const ridden = riddenTree(host);
  const add = (bvh: MeshBVH, matrix: Matrix4, rides?: BufferGeometry) => {
    const toClimber = new Matrix4().multiplyMatrices(toClimberSpace, matrix);
    const e = toClimber.elements;
    const scales = [0, 4, 8].map((c) => Math.sqrt(e[c]! * e[c]! + e[c + 1]! * e[c + 1]! + e[c + 2]! * e[c + 2]!));
    surfaces.push({
      bvh,
      toClimber,
      toSurface: toClimber.clone().invert(),
      normals: new Matrix3().getNormalMatrix(toClimber),
      minScale: Math.min(...scales),
      ...(rides && { rides }),
    });
  };
  const visit = (object: Object3D, parentWorld: Matrix4) => {
    if (object === climber) return;
    const plant = object as Object3D & { isPlant?: boolean; definition?: { habit: string }; wood?: Object3D };
    const world = new Matrix4().multiplyMatrices(parentWorld, localMatrix(object));
    if (plant.isPlant) {
      // A tree.js Plant: climbed on its wood only; a Climber is never a Host (no ivy on ivy).
      if (plant.definition?.habit === 'climber' || !plant.wood) return;
      // The Tree it Rides (ADR 0025): its wood, as routed on the full-grown Tree, also hands out its Wind and Growth.
      if (object === ridden) {
        const wood = plant.wood as Mesh;
        add(bvhOf(wood.geometry), new Matrix4().multiplyMatrices(world, localMatrix(wood)), wood.geometry);
        return;
      }
      visit(plant.wood, world);
      return;
    }
    if (object instanceof BatchedMesh) addBatched(object, world, add);
    else if (object instanceof InstancedMesh) {
      const bvh = bvhOf(object.geometry);
      const instance = new Matrix4();
      for (let i = 0; i < object.count; i++) {
        object.getMatrixAt(i, instance);
        add(bvh, new Matrix4().multiplyMatrices(world, instance));
      }
    } else if (object instanceof SkinnedMesh) add(posedBvh(object), world);
    else if (object instanceof Mesh) add(bvhOf(object.geometry), world);
    for (const child of object.children) visit(child, world);
  };
  for (const object of host?.objects ?? []) visit(object, object.parent ? worldMatrix(object.parent) : new Matrix4());
  return surfaces.length > 0 ? surfaceQueries(surfaces) : undefined;
}

/** A tree.js Plant as a Host object: what riding it needs. */
export interface HostTree extends Object3D {
  readonly isPlant: true;
  readonly definition: { readonly habit: string };
  readonly wood: Mesh;
}

/**
 * The Host Tree a Climber Rides (ADR 0025): the first tree.js Plant of Habit Tree among the Host's objects
 * (and their children, in order), or undefined. Further Trees are climbed as plain wood.
 */
export function riddenTree(host: Host | undefined): HostTree | undefined {
  let found: HostTree | undefined;
  const visit = (object: Object3D) => {
    if (found) return;
    const plant = object as Partial<HostTree>;
    if (plant.isPlant) {
      if (plant.definition?.habit === 'tree' && plant.wood) found = object as HostTree;
      return;
    }
    for (const child of object.children) visit(child);
  };
  for (const object of host?.objects ?? []) visit(object);
  return found;
}

/**
 * Where a ridden Host Tree's wood sits in the Climber's space (ADR 0025): Tree space → Climber space, from
 * their transforms as they are now (in world space without `climber`), without writing to any object.
 */
export function hostTreeMatrix(tree: HostTree, climber?: Object3D): Matrix4 {
  const toClimberSpace = climber ? worldMatrix(climber).invert() : new Matrix4();
  return toClimberSpace.multiply(worldMatrix(tree.wood));
}

/** An object's local matrix from its transform as it is now (or its own `matrix` when the app manages it). */
export function localMatrix(object: Object3D): Matrix4 {
  return object.matrixAutoUpdate ? new Matrix4().compose(object.position, object.quaternion, object.scale) : object.matrix.clone();
}

/** An object's world matrix from its own and its parents' transforms, without writing to any of them. */
export function worldMatrix(object: Object3D): Matrix4 {
  const chain: Object3D[] = [];
  for (let o: Object3D | null = object; o; o = o.parent) chain.unshift(o);
  return chain.reduce((m, o) => m.multiply(localMatrix(o)), new Matrix4());
}

/** The cached BVH of a geometry (or of one range of it): built on a private geometry sharing its positions, never on the geometry itself. */
function bvhOf(geometry: BufferGeometry, range?: { start: number; count: number; vertexStart: number; vertexCount: number }): MeshBVH {
  const key = range ? `${range.start}:${range.count}:${range.vertexStart}` : 'all';
  const version = versionOf(geometry);
  let cached = BVHS.get(geometry);
  if (cached?.key !== version) BVHS.set(geometry, (cached = { key: version, byRange: new Map() }));
  const { byRange } = cached;
  let bvh = byRange.get(key);
  if (!bvh) {
    bvh = new MeshBVH(privateGeometry(geometry.getAttribute('position') as BufferAttribute, geometry.index, range));
    byRange.set(key, bvh);
  }
  return bvh;
}

/**
 * A geometry of its own for a BVH: the source's positions (shared, read only) and a copy of its index (or
 * one made for a non-indexed geometry), limited to `range`. Building a BVH reorders its index; the copy
 * keeps the Host's own geometry untouched.
 */
function privateGeometry(
  position: BufferAttribute,
  index: BufferAttribute | null,
  range?: { start: number; count: number; vertexStart: number; vertexCount: number },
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

/** A SkinnedMesh in its current pose (bones and morph targets applied), as three's raycast sees it. Not cached: the pose changes. */
function posedBvh(mesh: SkinnedMesh): MeshBVH {
  const source = mesh.geometry.getAttribute('position');
  const posed = new Float32Array(source.count * 3);
  const vertex = new Vector3();
  for (let i = 0; i < source.count; i++) {
    mesh.getVertexPosition(i, vertex);
    vertex.toArray(posed, i * 3);
  }
  return new MeshBVH(privateGeometry(new BufferAttribute(posed, 3), mesh.geometry.index));
}

/** Every instance of a BatchedMesh: the BVH of its geometry's range, at its matrix. */
function addBatched(mesh: BatchedMesh, world: Matrix4, add: (bvh: MeshBVH, matrix: Matrix4) => void): void {
  const instance = new Matrix4();
  const batched = mesh as BatchedMesh & { instanceCount: number; maxInstanceCount: number };
  for (let i = 0; i < batched.maxInstanceCount; i++) {
    let geometryId: number;
    try {
      geometryId = mesh.getGeometryIdAt(i);
    } catch {
      continue; // a deleted instance
    }
    if (geometryId < 0) continue;
    const range = mesh.getGeometryRangeAt(geometryId);
    if (!range) continue;
    mesh.getMatrixAt(i, instance);
    add(
      bvhOf(mesh.geometry, { start: range.start, count: range.count, vertexStart: range.vertexStart, vertexCount: range.vertexCount }),
      new Matrix4().multiplyMatrices(world, instance),
    );
  }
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
function surfaceQueries(surfaces: Surface[]): HostSurface {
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
