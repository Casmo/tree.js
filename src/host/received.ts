// The Re-route Worker's side of a Host (ADR 0030): the Host queries rebuilt from a HostSnapshot, with the
// geometries (and their BVHs) kept between Re-routes. three's core only: no renderer in the Worker.
import type { MeshBVH } from 'three-mesh-bvh';
import { BufferAttribute, BufferGeometry, Matrix4 } from 'three';
import type { GrowContext } from '../generator';
import { bvhOver, makeSurface, surfaceQueries, type Surface } from './queries';
import type { AttributeData, GeometryData, HostSnapshot } from './snapshot';

/** A snapshot names a geometry the receiver does not hold (the sender has to send them all again). */
export class MissingGeometry extends Error {
  constructor(id: number) {
    super(`tree.js: the Re-route Worker lacks Host geometry ${id}`);
  }
}

interface Held {
  position: BufferAttribute;
  index: BufferAttribute | null;
  rides?: BufferGeometry;
  /** Range key → BVH (`all` for the whole geometry). */
  bvhs: Map<string, MeshBVH>;
}

/**
 * The Host geometries a Worker holds, by id: each snapshot brings the new and changed ones, and those it no
 * longer names are dropped. Gives the same Host queries as `hostContext` on the main thread.
 */
export class ReceivedHost {
  private held = new Map<number, Held>();

  /** The Host of `snapshot` as routing reads it (as `hostContext` gives it on the main thread). */
  context(snapshot: HostSnapshot): Pick<GrowContext, 'host' | 'points' | 'clear'> {
    for (const data of snapshot.geometries) this.held.set(data.id, held(data));
    const used = new Set<number>();
    const surfaces: Surface[] = [];
    for (const surface of snapshot.surfaces) {
      const geometry = this.held.get(surface.geometry);
      if (!geometry) throw new MissingGeometry(surface.geometry);
      used.add(surface.geometry);
      const { range } = surface;
      const key = range ? `${range.start}:${range.count}:${range.vertexStart}` : 'all';
      let bvh = geometry.bvhs.get(key);
      if (!bvh) geometry.bvhs.set(key, (bvh = bvhOver(geometry.position, geometry.index, range)));
      surfaces.push(makeSurface(bvh, new Matrix4().fromArray(surface.toClimber), surface.rides && geometry.rides));
    }
    for (const id of this.held.keys()) if (!used.has(id) || id < 0) this.held.delete(id);
    const context: Pick<GrowContext, 'host' | 'points' | 'clear'> = {};
    if (surfaces.length) context.host = surfaceQueries(surfaces);
    if (snapshot.points) context.points = snapshot.points;
    if (snapshot.clear) context.clear = snapshot.clear;
    return context;
  }
}

const attribute = (data: AttributeData) => new BufferAttribute(data.array, data.itemSize, data.normalized);

function held(data: GeometryData): Held {
  const position = attribute(data.position);
  const result: Held = { position, index: data.index && attribute(data.index), bvhs: new Map() };
  if (data.rides) {
    const wood = new BufferGeometry();
    wood.setAttribute('position', position);
    for (const [name, values] of Object.entries(data.rides)) wood.setAttribute(name, attribute(values));
    result.rides = wood;
  }
  return result;
}
