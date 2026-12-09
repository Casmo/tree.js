// Reads a Host's three.js objects for routing (ADR 0024). With ./queries the only modules that load three-mesh-bvh
// (research #184): imported by name, never patching three's prototypes, and reached only from a Climber's createPlant. The Generator, Forest, Light level,
// bake, Styles and Species never import it.
import type { MeshBVH } from 'three-mesh-bvh';
import {
  BatchedMesh,
  Box3,
  BufferAttribute,
  BufferGeometry,
  InstancedMesh,
  InterleavedBufferAttribute,
  Matrix4,
  Mesh,
  Object3D,
  SkinnedMesh,
  type SphereGeometry,
  Vector3,
  type Vector3Like,
} from 'three/webgpu';
import type { ClearZone, HostPoint, HostSurface, Vec3 } from '../generator';
import { bvhOver, makeSurface, surfaceQueries, type GeometryRange, type Surface } from './queries';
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
  const clear = hostClearZones(host, climber);
  if (clear) context.clear = clear;
  return context;
}

/** A Host's Clear Zones in the space of `climber` (world space without one), or undefined without any. */
export function hostClearZones(host: Host | undefined, climber?: Object3D): ClearZone[] | undefined {
  const toClimber = climber ? worldMatrix(climber).invert() : new Matrix4();
  const zones = (host?.clear ?? []).flatMap((object) => clearZone(object, toClimber) ?? []);
  return zones.length ? zones : undefined;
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

/**
 * One BVH per BufferGeometry (per geometry and range for a BatchedMesh), built on a private copy of its index,
 * for the positions and index as they are (their identity and version): a geometry edited (and flagged with
 * `needsUpdate`) gets a new one.
 */
const BVHS = new WeakMap<BufferGeometry, { key: string; byRange: Map<string, MeshBVH> }>();

/** How often a geometry was reported edited in place (see {@link forgetBvhs}); part of its {@link geometryVersion}. */
const EDITS = new WeakMap<BufferGeometry, number>();

/**
 * Drops the BVHs of a geometry, for one edited in place without a version change (`hostChanged(object)`): its
 * {@link geometryVersion} changes, so the Re-route Worker is sent its vertices again too.
 */
export function forgetBvhs(geometry: BufferGeometry): void {
  BVHS.delete(geometry);
  EDITS.set(geometry, (EDITS.get(geometry) ?? 0) + 1);
}

/** The ids the BVH cache gives attributes (to tell a swapped attribute from an edited one). */
const ATTRIBUTE_IDS = new WeakMap<object, number>();
let nextAttribute = 1;
const attributeId = (a: object) => {
  let n = ATTRIBUTE_IDS.get(a);
  if (n === undefined) ATTRIBUTE_IDS.set(a, (n = nextAttribute++));
  return n;
};
const versionNumber = (a: BufferAttribute | InterleavedBufferAttribute) => (a instanceof InterleavedBufferAttribute ? a.data.version : a.version);

/**
 * A geometry's id (stable while it lives), for the Re-route Worker's cache of Host geometry (ADR 0030).
 */
export function geometryId(geometry: BufferGeometry): number {
  return attributeId(geometry);
}

/**
 * A key that changes whenever a geometry's vertices may have: its position and index attributes (identity and
 * version) and the edits reported for it. The BVH cache and the Re-route Worker's geometry cache use it.
 */
export function geometryVersion(geometry: BufferGeometry): string {
  const position = geometry.getAttribute('position') as BufferAttribute | InterleavedBufferAttribute;
  const index = geometry.index;
  return `${attributeId(position)}:${versionNumber(position)}:${index ? `${attributeId(index)}:${index.version}` : ''}:${EDITS.get(geometry) ?? 0}`;
}

/**
 * Where one set of a Host's triangles comes from: a geometry (one range of it for a BatchedMesh), or a
 * SkinnedMesh's current pose (positions made afresh on every read, sharing the mesh's index).
 */
export type SurfaceSource = { geometry: BufferGeometry; range?: GeometryRange } | { posed: BufferAttribute; index: BufferAttribute | null };

/**
 * Walks a Host's surfaces as routing reads them, in the space of `climber` (world space without one): each
 * triangle source with its matrix to Climber space, and for the ridden Host Tree (ADR 0025) its wood geometry,
 * whose Wind and Growth a Climber copies. `climber` itself is never a surface; nothing is written to any object.
 */
export function eachSurface(
  host: Host | undefined,
  climber: Object3D | undefined,
  add: (source: SurfaceSource, toClimber: Matrix4, rides?: BufferGeometry) => void,
): void {
  const toClimberSpace = climber ? worldMatrix(climber).invert() : new Matrix4();
  const ridden = riddenTree(host);
  const at = (matrix: Matrix4) => new Matrix4().multiplyMatrices(toClimberSpace, matrix);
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
        add({ geometry: wood.geometry }, at(new Matrix4().multiplyMatrices(world, localMatrix(wood))), wood.geometry);
        return;
      }
      visit(plant.wood, world);
      return;
    }
    if (object instanceof BatchedMesh) eachBatched(object, world, (source, matrix) => add(source, at(matrix)));
    else if (object instanceof InstancedMesh) {
      const instance = new Matrix4();
      for (let i = 0; i < object.count; i++) {
        object.getMatrixAt(i, instance);
        add({ geometry: object.geometry }, at(new Matrix4().multiplyMatrices(world, instance)));
      }
    } else if (object instanceof SkinnedMesh) add(posed(object), at(world));
    else if (object instanceof Mesh) add({ geometry: object.geometry as BufferGeometry }, at(world));
    for (const child of object.children) visit(child, world);
  };
  for (const object of host?.objects ?? []) visit(object, object.parent ? worldMatrix(object.parent) : new Matrix4());
}

/**
 * The surfaces of a Host, as a {@link HostSurface} in the space of `climber` (its world matrix as it is
 * now, from its own and its parents' transforms; nothing is written to any object), or in world space
 * without one (a Climber at the origin, as at createPlant). `climber` itself is never a surface. Returns undefined
 * when the Host has no surfaces to climb (no objects, or none with meshes): the Climber then spreads as
 * ground cover.
 */
export function hostSurface(host: Host | undefined, climber?: Object3D): HostSurface | undefined {
  const surfaces: Surface[] = [];
  eachSurface(host, climber, (source, toClimber, rides) => {
    const bvh = 'posed' in source ? bvhOver(source.posed, source.index) : bvhOf(source.geometry, source.range);
    surfaces.push(makeSurface(bvh, toClimber, rides));
  });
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
function bvhOf(geometry: BufferGeometry, range?: GeometryRange): MeshBVH {
  const key = range ? `${range.start}:${range.count}:${range.vertexStart}` : 'all';
  const version = geometryVersion(geometry);
  let cached = BVHS.get(geometry);
  if (cached?.key !== version) BVHS.set(geometry, (cached = { key: version, byRange: new Map() }));
  const { byRange } = cached;
  let bvh = byRange.get(key);
  if (!bvh) {
    bvh = bvhOver(geometry.getAttribute('position') as BufferAttribute, geometry.index, range);
    byRange.set(key, bvh);
  }
  return bvh;
}

/** A SkinnedMesh in its current pose (bones and morph targets applied), as three's raycast sees it. Not cached: the pose changes. */
function posed(mesh: SkinnedMesh): SurfaceSource {
  const source = mesh.geometry.getAttribute('position');
  const positions = new Float32Array(source.count * 3);
  const vertex = new Vector3();
  for (let i = 0; i < source.count; i++) {
    mesh.getVertexPosition(i, vertex);
    vertex.toArray(positions, i * 3);
  }
  return { posed: new BufferAttribute(positions, 3), index: mesh.geometry.index };
}

/** Every instance of a BatchedMesh: its geometry's range, at its matrix. */
function eachBatched(mesh: BatchedMesh, world: Matrix4, add: (source: SurfaceSource, matrix: Matrix4) => void): void {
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
      { geometry: mesh.geometry, range: { start: range.start, count: range.count, vertexStart: range.vertexStart, vertexCount: range.vertexCount } },
      new Matrix4().multiplyMatrices(world, instance),
    );
  }
}

const v = (x: Vector3): Vec3 => [x.x, x.y, x.z];
