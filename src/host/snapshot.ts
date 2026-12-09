// A Host as plain data for the Re-route Worker (ADR 0030): matrices, Attachment Points and Clear Zones every
// time, vertices only when they changed since the Worker last got them.
import { BufferAttribute, InterleavedBufferAttribute, type BufferGeometry, type Object3D } from 'three/webgpu';
import type { ClearZone, HostPoint } from '../generator';
import type { GeometryRange } from './queries';
import { eachSurface, geometryId, geometryVersion, hostClearZones, hostPoints, type Host } from './surface';

/** A typed array as a Worker gets it. */
export type AttributeArray = Float32Array | Float64Array | Int8Array | Uint8Array | Int16Array | Uint16Array | Int32Array | Uint32Array;

/** One vertex attribute, de-interleaved: its own array, as three reads it (`itemSize`, `normalized`). */
export interface AttributeData {
  array: AttributeArray;
  itemSize: number;
  normalized: boolean;
}

/** A Host geometry's vertices: positions, index, and for the ridden Host Tree's wood what riding reads of it. */
export interface GeometryData {
  id: number;
  position: AttributeData;
  index: AttributeData | null;
  /** The ridden Tree's wood (ADR 0025): its `normal`, `aGrowth`, `aWind` and `aOrigin`. */
  rides?: Record<string, AttributeData>;
}

/** One triangle set of a Host: a geometry (by id), the range of it (a BatchedMesh), its matrix to Climber space. */
export interface SurfaceData {
  geometry: number;
  range?: GeometryRange;
  /** Surface space → Climber space, column-major. */
  toClimber: number[];
  /** The ridden Host Tree's wood. */
  rides?: true;
}

/**
 * A Host as routing reads it, in the Climber's space, as plain data: every surface, Attachment Point and
 * Clear Zone, and the vertices of the geometries the receiver does not have (or has an older version of).
 * A receiver keeps the geometries one snapshot names and drops the others.
 */
export interface HostSnapshot {
  surfaces: SurfaceData[];
  /** Geometries new or changed since the last snapshot sent to the same receiver. */
  geometries: GeometryData[];
  points?: HostPoint[];
  clear?: ClearZone[];
}

/** What riding a Host Tree reads of its wood besides positions (see `rideSample`). */
export const RIDE_READS = ['normal', 'aGrowth', 'aWind', 'aOrigin'] as const;

/** Ids for posed SkinnedMeshes: made afresh on every read, never cached (negative, apart from geometry ids). */
let nextPosed = -1;

/**
 * Snapshots of Hosts for one receiver (a Worker), remembering which geometry versions it holds, so vertices are
 * sent again only when they change (ADR 0030). Snapshots must reach the receiver in the order they are made.
 */
export class HostSnapshots {
  /** Geometry id → the version the receiver holds. */
  private sent = new Map<number, string>();

  /**
   * The Host as it is now in the space of `climber`, and the buffers to transfer with it (copies, so the Host's
   * own arrays are never detached).
   */
  snapshot(host: Host | undefined, climber: Object3D): { snapshot: HostSnapshot; transfer: ArrayBuffer[] } {
    const surfaces: SurfaceData[] = [];
    const geometries: GeometryData[] = [];
    const transfer: ArrayBuffer[] = [];
    const sent = new Map<number, string>();
    const send = (id: number, position: BufferAttribute | InterleavedBufferAttribute, index: BufferAttribute | null, rides?: BufferGeometry) => {
      const data: GeometryData = { id, position: attributeData(position, transfer), index: index && attributeData(index, transfer) };
      if (rides) data.rides = Object.fromEntries(RIDE_READS.map((name) => [name, attributeData(rides.getAttribute(name), transfer)]));
      geometries.push(data);
    };
    eachSurface(host, climber, (source, toClimber, rides) => {
      const surface: SurfaceData = { geometry: 0, toClimber: [...toClimber.elements] };
      if (rides) surface.rides = true;
      if ('posed' in source) {
        surface.geometry = nextPosed--;
        send(surface.geometry, source.posed, source.index);
      } else {
        const { geometry, range } = source;
        const id = geometryId(geometry);
        const version = `${geometryVersion(geometry)}${rides ? ':rides' : ''}`;
        surface.geometry = id;
        if (range) surface.range = range;
        if (!sent.has(id)) {
          sent.set(id, version);
          if (this.sent.get(id) !== version) send(id, geometry.getAttribute('position') as BufferAttribute, geometry.index, rides);
        }
      }
      surfaces.push(surface);
    });
    this.sent = sent;
    const points = hostPoints(host, climber);
    const clear = hostClearZones(host, climber);
    const snapshot: HostSnapshot = { surfaces, geometries };
    if (points) snapshot.points = points;
    if (clear) snapshot.clear = clear;
    return { snapshot, transfer };
  }

  /** The receiver lost what it held (a new Worker): every geometry is sent again. */
  reset(): void {
    this.sent.clear();
  }
}

/** An attribute's values in an array of their own (same type, de-interleaved), added to `transfer`. */
function attributeData(attribute: BufferAttribute | InterleavedBufferAttribute, transfer: ArrayBuffer[]): AttributeData {
  const { itemSize, normalized, count } = attribute;
  let array: AttributeArray;
  if (attribute instanceof InterleavedBufferAttribute) {
    const { stride, array: source } = attribute.data;
    const Type = source.constructor as new (length: number) => AttributeArray;
    array = new Type(count * itemSize);
    for (let i = 0; i < count; i++) for (let k = 0; k < itemSize; k++) array[i * itemSize + k] = source[i * stride + attribute.offset + k]!;
  } else {
    array = (attribute.array as AttributeArray).slice(0, count * itemSize);
  }
  transfer.push(array.buffer as ArrayBuffer);
  return { array, itemSize, normalized };
}
