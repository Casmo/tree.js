import { Vector3, type Object3D, type Vector3Like } from 'three/webgpu';

/**
 * An Attachment Point of a Host (ADR 0024): a named place that attracts nearby Strands to cling there (a
 * nail, a hook, a wire's end). It is an attractor, not a waypoint: Strands that come near bend toward it,
 * but are not forced to visit every point.
 */
export interface AttachmentPoint {
  name: string;
  /** Local to `object` when one is given (so the point moves with it), otherwise in the Climber's parent space. */
  position: Vector3Like | readonly [number, number, number];
  object?: Object3D;
}

const PREFIX = /^attach_/i;

/**
 * The Attachment Points of the `attach_*` empties in `object` and its descendants (as placed in Blender and
 * exported to glTF), in traversal order. Each point sits at its empty's origin and is local to it, so it moves
 * with the empty; its name is the empty's name without the `attach_` prefix.
 */
export function attachmentPointsFrom(object: Object3D): AttachmentPoint[] {
  const points: AttachmentPoint[] = [];
  object.traverse((child) => {
    if (PREFIX.test(child.name)) points.push({ name: child.name.replace(PREFIX, ''), position: new Vector3(), object: child });
  });
  return points;
}
