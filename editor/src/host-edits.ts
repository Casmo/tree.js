// Host edits in the Tree Editor (ADR 0038): pure functions from a list of the Preview Host's Attachment Points or
// the preview's Clear Zones to a new list with one edit. The Host panel and the viewport gizmo only call these;
// the store then re-routes the preview Climber (a Host change) and records an undo step.
import type { EditorClearZone, EditorPoint, Vec3Tuple } from './store';

/** How big a new Clear Zone is, metres. */
const ZONE_SIZE: Vec3Tuple = [0.6, 0.6, 0.6];

const replaced = <T>(list: readonly T[], index: number, item: T): T[] => list.map((old, i) => (i === index ? item : old));

/** Adds an Attachment Point at `position`, named "point <n>" with the first n no other point has. */
export function addPoint(points: readonly EditorPoint[], position: Vec3Tuple): EditorPoint[] {
  const names = new Set(points.map((point) => point.name));
  let n = 1;
  while (names.has(`point ${n}`)) n++;
  return [...points, { name: `point ${n}`, position }];
}

/** Renames point `index`; an empty name or one another point has keeps the list as it is. */
export function renamePoint(points: readonly EditorPoint[], index: number, name: string): readonly EditorPoint[] {
  const trimmed = name.trim();
  const point = points[index];
  if (!point || trimmed === '' || points.some((other) => other.name === trimmed)) return points;
  return replaced(points, index, { ...point, name: trimmed });
}

export function movePoint(points: readonly EditorPoint[], index: number, position: Vec3Tuple): EditorPoint[] {
  return replaced(points, index, { ...points[index]!, position });
}

export function removePoint(points: readonly EditorPoint[], index: number): EditorPoint[] {
  return points.filter((_, i) => i !== index);
}

/** Adds a Clear Zone box centred at `position`. */
export function addClearZone(zones: readonly EditorClearZone[], position: Vec3Tuple): EditorClearZone[] {
  return [...zones, { position, size: ZONE_SIZE }];
}

export function moveClearZone(zones: readonly EditorClearZone[], index: number, position: Vec3Tuple): EditorClearZone[] {
  return replaced(zones, index, { ...zones[index]!, position });
}

/** Sizes Clear Zone `index`; a size that is not > 0 on every axis keeps the list as it is. */
export function resizeClearZone(zones: readonly EditorClearZone[], index: number, size: Vec3Tuple): readonly EditorClearZone[] {
  if (!size.every((n) => n > 0 && Number.isFinite(n))) return zones;
  return replaced(zones, index, { ...zones[index]!, size });
}

export function removeClearZone(zones: readonly EditorClearZone[], index: number): EditorClearZone[] {
  return zones.filter((_, i) => i !== index);
}
