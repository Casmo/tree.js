import { color, float, mix, positionGeometry, smoothstep, varying } from 'three/tsl';
import type { Node } from 'three/webgpu';
import type { GroundTintDefinition, PlantDefinition } from '../definition';
import { growthPosition } from '../growth';

/**
 * The Ground Tint a Plant draws with: its `materials.bark.groundTint`, except on a Climber (ADR 0036), whose
 * height above its Rooting Point says nothing about the ground (a trailing Climber roots at the top of a wall).
 */
export function groundTintOf(definition: PlantDefinition): GroundTintDefinition | undefined {
  return definition.habit === 'climber' ? undefined : definition.materials.bark.groundTint;
}

/**
 * Ground Tint (GLOSSARY): how far the bark blends towards `tint.color` at tree-space height `y`
 * (on the grown tree): `strength` at and below the ground, easing (smoothstep) to 0 at `height`.
 */
export function groundTintAmount(tint: GroundTintDefinition, y: number): number {
  const t = Math.min(Math.max(y / tint.height, 0), 1);
  return tint.strength * (1 - t * t * (3 - 2 * t));
}

/**
 * The TSL twin of {@link groundTintAmount}, applied to a bark colour node: `mix(bark, tint, amount)`.
 * The height is the grown tree-space position (Growth `growth`, before Wind), from the vertex stage.
 */
export function applyGroundTint(bark: Node<'vec3'> | Node<'color'>, tint: GroundTintDefinition, growth: Node<'float'>): Node<'vec3'> {
  const y = varying(growthPosition(growth, positionGeometry).y);
  const amount = float(1).sub(smoothstep(0, tint.height, y)).mul(tint.strength);
  return mix(bark, color(tint.color), amount);
}
