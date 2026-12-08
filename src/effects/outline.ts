import { Color, type ColorRepresentation, type Node } from 'three/webgpu';
import { float, max, mix, select, uint, uniform, uv, vec2, vec4 } from 'three/tsl';
import type { LivePlantEffect } from './live';
import type { PlantEffectInput } from './mask';
import { EIGHT_DIRECTIONS, isFurther, requireInput, sizeOf, texelAt, plantIdAt } from './screen';

/** Tree outline settings. */
export interface PlantOutlineOptions {
  /** Line colour (default a dark green-brown). */
  color?: ColorRepresentation;
  /** Line width in pixels (default 2). */
  thickness?: number;
  /** Opacity of the line, 0..1 (default 1). */
  strength?: number;
  /**
   * Also draw the line between overlapping trees (Tree–Tree, Forest tree–Forest tree, Tree–Forest
   * tree): on a selected tree pixel next to another tree that is further away, so the line lies on
   * the front tree's side, as thick as the outer outline (with a standard, reversed or logarithmic
   * depth buffer). Needs the `plantId` and `depth` inputs (see `plantEffectsPass`). Default false.
   * Changing it builds a new graph.
   */
  betweenPlants?: boolean;
}

/**
 * Tree Effect: an outline along the silhouettes of the selected trees (the `selection` of the
 * tree mask, see `createPlantMask`; all trees by default), around the outside of the canopy and
 * the gaps in it. The line is drawn on the inside of the silhouette, so only tree pixels change.
 * With `betweenPlants`, it is also drawn where a tree overlaps another one behind it.
 */
export function plantOutline(input: PlantEffectInput, options: PlantOutlineOptions = {}): Node<'vec4'> {
  return livePlantOutline(input, options).node;
}

/** {@link plantOutline} with its settings as uniforms. */
export function livePlantOutline(input: PlantEffectInput, options: PlantOutlineOptions = {}): LivePlantEffect<PlantOutlineOptions> {
  const color = uniform(new Color());
  const thickness = uniform(0);
  const strength = uniform(0);
  const update = (o: PlantOutlineOptions): void => {
    color.value.set(o.color ?? '#1d2a14');
    thickness.value = o.thickness ?? 2;
    strength.value = o.strength ?? 1;
  };
  update(options);

  const { mask } = input;
  const step = vec2(thickness).div(sizeOf(mask));
  const centre = uv();
  // Fraction of neighbours (at `thickness` px) that are not selected tree pixels.
  // With betweenPlants, a neighbour of another tree that is further away counts as outside too.
  const behind = options.betweenPlants === true ? otherTreeBehind(input, thickness) : null;
  let outside: Node<'float'> = float(0);
  for (const [x, y] of EIGHT_DIRECTIONS) {
    const notSelected = float(1).sub(mask.sample(centre.add(step.mul(vec2(x, y)))).b);
    outside = outside.add(behind ? max(notSelected, behind(x, y)) : notSelected);
  }
  const edge = outside.mul(3 / EIGHT_DIRECTIONS.length).clamp(0, 1).mul(mask.sample(centre).b).mul(strength);
  return { node: vec4(mix(input.color.rgb, color, edge), input.color.a), update };
}

/**
 * For `betweenPlants`: a function giving, per direction, 1 where the neighbour at `thickness` px is a
 * different tree (another nonzero Tree ID) that is further from the camera than this pixel, 0
 * elsewhere, so the line lies on the front tree's side. IDs and depths are read with exact texel
 * loads; "further" follows the renderer's depth buffer (standard, reversed or logarithmic).
 */
function otherTreeBehind(input: PlantEffectInput, thickness: Node<'float'>): (x: number, y: number) => Node<'float'> {
  const how = 'use plantEffectsPass(scene, camera, selection, { plantId: true }), which has both';
  const plantId = requireInput('plantOutline with betweenPlants', input.plantId, 'plantId', how);
  const depth = requireInput('plantOutline with betweenPlants', input.depth, 'depth', how);
  const here = texelAt(plantId, vec2(0));
  const id = plantIdAt(plantId, here);
  const z = depth.load(here).x;
  return (x, y) => {
    const there = texelAt(plantId, vec2(x, y).mul(thickness));
    const other = plantIdAt(plantId, there);
    const further = isFurther(depth.load(there).x, z);
    return select(other.notEqual(uint(0)).and(other.notEqual(id)).and(further), float(1), float(0));
  };
}
