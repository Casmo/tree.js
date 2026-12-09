import { Color } from 'three/webgpu';
import { mix, vec3 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { leafYouth, leafYouthNode } from '../growth';

/** The young green a Climber's newest leaves take on near each tip (spec #206, ADR 0029), linear. */
const YOUNG_GREEN = new Color('#b4d65e');
/** How far a just-unfolded leaf goes toward {@link YOUNG_GREEN}. */
const YOUNG_TINT = 0.45;

/**
 * A Climber's leaf colour (`color`, its Season colour) tinted young-green just behind each tip (ADR 0029: leaves
 * unfold just behind each tip, young-green near it), fading as the Climber grows past them (see `leafYouth`).
 * `growth` is the Growth the leaves are drawn at.
 */
export function youngLeafColor(color: Node<'vec3'>, growth: Node<'float'>): Node<'vec3'> {
  return mix(color, vec3(YOUNG_GREEN.r, YOUNG_GREEN.g, YOUNG_GREEN.b), leafYouthNode(growth).mul(YOUNG_TINT));
}

/** {@link youngLeafColor} on the CPU (a Baked Plant): `color` (linear rgb) of a leaf whose unfold window ends at `end`. */
export function youngLeafColorAt(color: readonly number[], growth: number, end: number): [number, number, number] {
  const t = leafYouth(growth, end) * YOUNG_TINT;
  const young = [YOUNG_GREEN.r, YOUNG_GREEN.g, YOUNG_GREEN.b];
  return [0, 1, 2].map((c) => color[c]! + (young[c]! - color[c]!) * t) as [number, number, number];
}
