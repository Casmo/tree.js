import { attribute, float, Fn, normalGeometry, positionLocal } from 'three/tsl';
import type { Node, NodeBuilder } from 'three/webgpu';
import { MIN_WINDOW, SAPLING_SCALE, SAPLING_THICKNESS, YOUNG_LEAF_SPAN, type GrowthOptions } from './evaluate';

// The TSL twins of the helpers in `./evaluate.ts`, step for step.

/** Size of the whole tree at Growth `g` (twin of `treeScale`): the scale `growthPosition` gives the tree. */
export const growthScale = (g: Node<'float'>): Node<'float'> => float(SAPLING_SCALE).add(float(1 - SAPLING_SCALE).mul(g));

/** Branch thickness at Growth `g` (twin of `thickness`). */
const thickness = (g: Node<'float'>): Node<'float'> => float(SAPLING_THICKNESS).add(float(1 - SAPLING_THICKNESS).mul(g));

/** Where Growth `g` is in a window, 0..1, 1 from `end` on (a zero-width window is done at `end`). */
const windowProgress = (g: Node<'float'>, start: Node<'float'>, end: Node<'float'>): Node<'float'> =>
  g.sub(end).div(end.sub(start).max(MIN_WINDOW)).add(1).clamp(0, 1);

/** How far one part has sprouted, eased (twin of `partProgress`). */
function partProgress(g: Node<'float'>, start: Node<'float'>, end: Node<'float'>): Node<'float'> {
  const p = windowProgress(g, start, end);
  return p.mul(p).mul(float(3).sub(p.mul(2)));
}

/** How far one leaf has unfolded by its leaf curve, ease-out (twin of `leafProgress`). */
function leafProgress(g: Node<'float'>, start: Node<'float'>, end: Node<'float'>): Node<'float'> {
  const rest = float(1).sub(windowProgress(g, start, end));
  return float(1).sub(rest.mul(rest));
}

/**
 * Growth in TSL: the vertex position of a tree part at Growth `growth` (a float node, usually the
 * tree's Growth uniform; a Forest can pass a per-instance attribute instead). Same model and steps
 * as `growPositions` (see `./evaluate.ts`), driven by the Generator's `aGrowth` and `aOrigin` attributes;
 * on a geometry with `aTwigGrowth` (leaves, ADR 0020) by the leaf model, which rides on the twig. Which
 * of the two is decided when the shader is built for a geometry, so Growth stays a single uniform.
 *
 * `position` is the input position (default `positionLocal`). To compose with other vertex effects,
 * feed this node into them, e.g. `material.positionNode = windPosition(growthPosition(uGrowth))`:
 * Growth first, so the rest acts on the grown tree.
 */
export function growthPosition(growth: Node<'float'>, position: Node<'vec3'> = positionLocal, options: TslGrowthOptions = {}): Node<'vec3'> {
  return Fn((builder: NodeBuilder) => {
    const leaves = builder.geometry?.hasAttribute('aTwigGrowth') === true;
    const reroute = options.reroute && builder.geometry?.hasAttribute('aReroute') === true ? rerouteProgress(options.reroute) : null;
    return grown(growth, position, leaves, options.plantScale !== false, reroute);
  })() as unknown as Node<'vec3'>;
}

/** The uniforms a Climber's Re-route transition is played with (ADR 0030), each 0..1. */
export interface RerouteUniforms {
  /** 1 → 0 as the cut parts shrink back to their cut point. */
  shrink: Node<'float'>;
  /** 0 → 1 as the new parts grow out from it. */
  grow: Node<'float'>;
}

export interface TslGrowthOptions extends GrowthOptions {
  /**
   * A Climber's Re-route transition: on a geometry with `aReroute` (vec3: a window, and 0 = driven by `shrink`,
   * 1 = by `grow`), each part's sprout is multiplied by how far that uniform is through its window.
   */
  reroute?: RerouteUniforms;
}

/** How far a part is shown in a Re-route transition (see {@link TslGrowthOptions.reroute}). */
function rerouteProgress({ shrink, grow }: RerouteUniforms): Node<'float'> {
  const data = attribute<'vec3'>('aReroute', 'vec3');
  const driver = float(shrink).add(float(grow).sub(shrink).mul(data.z));
  return partProgress(driver, data.x, data.y);
}

function grown(growth: Node<'float'>, position: Node<'vec3'>, leaves: boolean, plantScale: boolean, reroute: Node<'float'> | null): Node<'vec3'> {
  const g = float(growth).clamp(0, 1);
  const data = attribute<'vec3'>('aGrowth', 'vec3');
  const origin = attribute<'vec3'>('aOrigin', 'vec3');
  const [start, end, radius] = [data.x, data.y, data.z];

  const scale = growthScale(g);
  const thin = float(1).sub(thickness(g));
  const thick = position.sub(normalGeometry.mul(radius).mul(thin));
  let sprouted: Node<'vec3'>;
  if (leaves) {
    // A leaf unfolds by its leaf curve times its twig's progress, and is carried by its twig's sprout.
    const twigWindow = attribute<'vec2'>('aTwigGrowth', 'vec2');
    const twigOrigin = attribute<'vec3'>('aTwigOrigin', 'vec3');
    const twigOnly = partProgress(g, twigWindow.x, twigWindow.y);
    const twig = reroute ? twigOnly.mul(reroute) : twigOnly;
    const unfolded = thick.sub(thick.sub(origin).mul(float(1).sub(leafProgress(g, start, end).mul(twig))));
    sprouted = unfolded.sub(unfolded.sub(twigOrigin).mul(float(1).sub(twig)));
  } else {
    const part = partProgress(g, start, end);
    sprouted = thick.sub(thick.sub(origin).mul(float(1).sub(reroute ? part.mul(reroute) : part)));
  }
  return plantScale ? sprouted.sub(sprouted.mul(float(1).sub(scale))) : sprouted;
}

/**
 * Riding a Host Tree in TSL (ADR 0025; twin of `rideGrowPositions`): `position` (the Climber's own grown
 * position) moved as the Tree's wood where the vertex clings, at the Tree's Growth `hostGrowth` (the Tree's
 * own Growth uniform, so a Host Growth change is one uniform, never a Re-route). `hostBase` is the Tree's
 * base point in the Climber's space. Only for a geometry with ride attributes.
 */
export function rideGrowthPosition(hostGrowth: Node<'float'>, position: Node<'vec3'>, hostBase: Node<'vec3'>): Node<'vec3'> {
  const g = float(hostGrowth).clamp(0, 1);
  const host = attribute<'vec3'>('aHostGrowth', 'vec3');
  const origin = attribute<'vec3'>('aHostOrigin', 'vec3');
  const thick = position.sub(attribute<'vec3'>('aHostThicken', 'vec3').mul(float(1).sub(thickness(g))));
  const sprouted = thick.sub(thick.sub(origin).mul(float(1).sub(partProgress(g, host.x, host.y))));
  const scaled = sprouted.sub(sprouted.sub(hostBase).mul(float(1).sub(growthScale(g))));
  // Only riding vertices (aHostGrowth.z = 1) move with the Tree.
  return position.add(scaled.sub(position).mul(host.z));
}

/** How young a Climber leaf looks at Growth `growth`, from its `aGrowth` unfold window (twin of `leafYouth`). */
export function leafYouthNode(growth: Node<'float'>): Node<'float'> {
  const end = attribute<'vec3'>('aGrowth', 'vec3').y;
  return float(1).sub(float(growth).clamp(0, 1).sub(end).div(YOUNG_LEAF_SPAN).clamp(0, 1));
}
