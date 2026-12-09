import { Box3, BufferAttribute, BufferGeometry, InstancedMesh, InterleavedBufferAttribute, Matrix4, Mesh, Object3D, Vector3 } from 'three/webgpu';
import type { Box, HostChange, HostPoint } from '../generator';
import { forgetBvhs, hostPoints, localMatrix, worldMatrix, type Host } from './surface';

/** What the Host Watch remembers of one mesh (or tree.js Plant wood) of a Host: where it is and its shape. */
interface Entry {
  /** Its matrix in the Climber's space. */
  matrix: Matrix4;
  /** Its geometry's identity and version, and the Plant version for a tree.js Plant's wood. */
  shape: string;
  /** Its bounds in its own space (all instances for an InstancedMesh). */
  local: Box3;
}

/** The ids the watch gives geometries and attributes (their `id`s alone can repeat across kinds). */
const ids = new WeakMap<object, number>();
let next = 1;
const idOf = (object: object) => {
  let id = ids.get(object);
  if (id === undefined) ids.set(object, (id = next++));
  return id;
};

/** A geometry's bounds in its own space, per version of its positions. */
const BOUNDS = new WeakMap<BufferGeometry, { key: string; box: Box3 }>();

/**
 * The Host Watch (ADR 0030): what a Climber last routed on, and what changed since. Each look compares every
 * Host mesh's matrix in the Climber's space and its geometry's identity and position version (and a tree.js
 * Plant's version, which changes when it is regrown), the Attachment Points and the Clear Zones: a few
 * number compares, nothing recomputed. The changed region is the union of the old and new bounds of what
 * changed, in the Climber's space. Moving the Climber with its Host changes nothing; moving it alone moves
 * every Host object in its space. Nothing is written to any object.
 */
export class HostWatch {
  private entries: Map<Object3D, Entry>;
  private points: HostPoint[];

  constructor(
    private readonly host: Host | undefined,
    private readonly climber: Object3D,
  ) {
    this.entries = this.look();
    this.points = hostPoints(host, climber) ?? [];
  }

  /** What changed since the last look (null for nothing), and remembers the Host as it is now. */
  changed(): HostChange | null {
    return this.compare(new Set());
  }

  /**
   * As {@link changed}, but every mesh under `object` counts as changed even if nothing the watch sees did (its
   * vertices edited in place, say): its cached bounds and Host queries are made afresh.
   */
  objectChanged(object: Object3D): HostChange {
    const forced = new Set<Object3D>();
    object.traverse((o) => {
      forced.add(o);
      const geometry = (o as Mesh).geometry as BufferGeometry | undefined;
      if (geometry?.isBufferGeometry) {
        BOUNDS.delete(geometry);
        forgetBvhs(geometry);
      }
      const wood = (o as { isPlant?: boolean; wood?: Mesh }).isPlant ? (o as { wood?: Mesh }).wood : undefined;
      if (wood) forced.add(wood);
    });
    return this.compare(forced) ?? { surfaces: [], points: [] };
  }

  private compare(forced: Set<Object3D>): HostChange | null {
    const entries = this.look();
    const surfaces: Box[] = [];
    const add = (entry: Entry | undefined) => {
      if (!entry || entry.local.isEmpty()) return;
      const box = entry.local.clone().applyMatrix4(entry.matrix);
      surfaces.push({ min: box.min.toArray(), max: box.max.toArray() });
    };
    for (const [object, now] of entries) {
      const before = this.entries.get(object);
      if (before && !forced.has(object) && before.shape === now.shape && near(before.matrix, now.matrix)) {
        // Kept as it was routed, so changes too small to see cannot add up.
        entries.set(object, before);
        continue;
      }
      add(before);
      add(now);
    }
    for (const [object, before] of this.entries) if (!entries.has(object)) add(before);
    this.entries = entries;

    const points = hostPoints(this.host, this.climber) ?? [];
    const moved: Box[] = [];
    const same = (a: HostPoint | undefined, b: HostPoint | undefined) =>
      !!a && !!b && a.name === b.name && a.position.every((c, i) => Math.abs(c - b.position[i]!) <= TOLERANCE);
    const kept: HostPoint[] = [];
    for (let i = 0; i < Math.max(points.length, this.points.length); i++) {
      const before = this.points[i];
      const now = points[i];
      if (same(before, now)) {
        kept.push(before!);
        continue;
      }
      if (before) moved.push({ min: before.position, max: before.position });
      if (now) {
        moved.push({ min: now.position, max: now.position });
        kept.push(now);
      }
    }
    this.points = kept;
    return surfaces.length || moved.length ? { surfaces, points: moved } : null;
  }

  /** Every mesh the Host's objects and Clear Zones hold, as routing reads them (see `hostSurface`). */
  private look(): Map<Object3D, Entry> {
    const toClimber = worldMatrix(this.climber).invert();
    const entries = new Map<Object3D, Entry>();
    const visit = (object: Object3D, parentWorld: Matrix4) => {
      if (object === this.climber) return;
      const world = new Matrix4().multiplyMatrices(parentWorld, localMatrix(object));
      const plant = object as Object3D & { isPlant?: boolean; definition?: { habit: string }; wood?: Mesh; version?: number };
      if (plant.isPlant) {
        if (plant.definition?.habit === 'climber' || !plant.wood) return;
        const wood = plant.wood;
        const matrix = new Matrix4().multiplyMatrices(toClimber, world).multiply(localMatrix(wood));
        entries.set(wood, { matrix, shape: `${shapeOf(wood)}#${plant.version ?? 0}`, local: boundsOf(wood.geometry) });
        return;
      }
      if (object instanceof Mesh) {
        entries.set(object, { matrix: new Matrix4().multiplyMatrices(toClimber, world), shape: shapeOf(object), local: localBounds(object) });
      }
      for (const child of object.children) visit(child, world);
    };
    for (const object of [...(this.host?.objects ?? []), ...(this.host?.clear ?? [])]) {
      visit(object, object.parent ? worldMatrix(object.parent) : new Matrix4());
    }
    return entries;
  }
}

/**
 * Matrices equal but for rounding: a Climber moved together with its Host gives the same matrix in its space
 * only up to floating-point error. A micrometre at most, in the Climber's space.
 */
const TOLERANCE = 1e-6;
function near(a: Matrix4, b: Matrix4): boolean {
  for (let i = 0; i < 16; i++) if (Math.abs(a.elements[i]! - b.elements[i]!) > TOLERANCE) return false;
  return true;
}

/** A mesh's shape as the watch sees it: its geometry and position attribute identity and version, and its instances. */
function shapeOf(mesh: Mesh): string {
  const geometry = mesh.geometry as BufferGeometry;
  const position = geometry.getAttribute('position') as BufferAttribute | InterleavedBufferAttribute | undefined;
  const version = position ? (position instanceof InterleavedBufferAttribute ? position.data.version : position.version) : -1;
  let shape = `${idOf(geometry)}:${position ? idOf(position) : 0}:${version}:${geometry.index ? `${idOf(geometry.index)}.${geometry.index.version}` : ''}`;
  if (mesh instanceof InstancedMesh) shape += `|${mesh.count}:${mesh.instanceMatrix.version}`;
  return shape;
}

/** A mesh's bounds in its own space: of all its instances for an InstancedMesh. */
function localBounds(mesh: Mesh): Box3 {
  const own = boundsOf(mesh.geometry as BufferGeometry);
  if (!(mesh instanceof InstancedMesh)) return own;
  const box = new Box3();
  const instance = new Matrix4();
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, instance);
    box.union(own.clone().applyMatrix4(instance));
  }
  return box;
}

/** A geometry's bounds, from its positions (cached per version; the geometry's own `boundingBox` is not written). */
function boundsOf(geometry: BufferGeometry): Box3 {
  const position = geometry.getAttribute('position') as BufferAttribute | undefined;
  const key = position ? `${idOf(position)}:${position.version}` : 'none';
  const cached = BOUNDS.get(geometry);
  if (cached?.key === key) return cached.box;
  const box = new Box3();
  if (position) {
    const v = new Vector3();
    for (let i = 0; i < position.count; i++) box.expandByPoint(v.fromBufferAttribute(position, i));
  }
  BOUNDS.set(geometry, { key, box });
  return box;
}
