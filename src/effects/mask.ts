import { Vector4, type Camera, type Material, type MRTNode, type Node, type NodeBuilder, type Object3D, type TextureNode } from 'three/webgpu';
import { float, Fn, mrt, uniform, vec4 } from 'three/tsl';

/** Name of the tree mask output in a pass's MRT (`scenePass.getTextureNode(PLANT_MASK)`). */
export const PLANT_MASK = 'plantMask';

/** The part of a plant a material draws (ADR 0026, 0036: Flowers are the fourth). */
export type PlantPart = 'bark' | 'leaves' | 'fruit' | 'flowers';

/** Every plant part, in their fixed order. */
export const PLANT_PARTS: readonly PlantPart[] = ['bark', 'leaves', 'fruit', 'flowers'];

/**
 * Which plant part a material draws: 'bark', 'leaves', 'fruit' or 'flowers' for tree.js materials (and their
 * clones), `null` for anything else. Tree Effects only change the pixels drawn by these materials.
 */
export function plantPartOf(material: Material | null | undefined): PlantPart | null {
  const part: unknown = material?.userData.plantPart;
  return typeof part === 'string' && (PLANT_PARTS as readonly string[]).includes(part) ? (part as PlantPart) : null;
}

// Materials that draw wood and leaves in one mesh (the Impostor cards) say per fragment which is which.
const leafMasks = new WeakMap<Material, Node<'float'>>();

/**
 * @internal For a material with `plantPart` 'leaves' that also draws wood (an Impostor card): the
 * fragment's leaf amount (0 wood .. 1 leaves), the tree mask's g there.
 */
export function setPlantLeafMask(material: Material, leaf: Node<'float'>): void {
  leafMasks.set(material, leaf);
}

/** @internal The leaf amount of the fragment drawn (see {@link setPlantLeafMask}), 1 for every other material. */
export const leafMaskOf = Fn((builder: NodeBuilder) => leafMasks.get(builder.material as Material) ?? float(1)) as unknown as () => Node<'float'>;

// Materials that draw a riding Climber within its Host's picture (a Dressed Variant's Impostor card, ADR 0032).
const climberMasks = new WeakMap<Material, Node<'float'>>();

/**
 * @internal For a material that draws a Host Tree with the Climber riding it in one picture (a Dressed
 * Variant's Impostor card): the fragment's Climber share (0 Host .. 1 Climber), so the part and Habit at a
 * pixel say `climber` on the ivy's texels (ADR 0036).
 */
export function setPlantClimberMask(material: Material, climber: Node<'float'>): void {
  climberMasks.set(material, climber);
}

/** @internal The material's per-fragment Climber share (see {@link setPlantClimberMask}), `undefined` for every other material. */
export function plantClimberMaskOf(material: Material): Node<'float'> | undefined {
  return climberMasks.get(material);
}

/** @internal The Climber share of the fragment drawn (see {@link setPlantClimberMask}), 0 for every other material. */
export const climberMaskOf = Fn((builder: NodeBuilder) => climberMasks.get(builder.material as Material) ?? float(0)) as unknown as () => Node<'float'>;

/** Whether the object or an ancestor is selected; a Climber riding a Host Tree is selected with its Tree (ADR 0036). */
function isSelected(object: Object3D | null, selection: readonly Object3D[]): boolean {
  for (let o = object; o; o = o.parent) {
    if (selection.includes(o)) return true;
    const host = (o as { hostTree?: Object3D | null }).hostTree;
    if (host && isSelected(host, selection)) return true;
  }
  return false;
}

/**
 * TSL node: the tree mask value of the object being drawn, `vec4(tree, leaves, selected, 1)`:
 * r = 1 on plant pixels (bark, leaves, Fruit and Flowers), g = 1 on leaf and Flower pixels, b = 1 on pixels of selected trees (the outline's
 * selection), 0 elsewhere. A per-object uniform decided from the drawn material
 * ({@link plantPartOf}), so no tree material is changed and every other object writes 0. An Impostor
 * card (wood and leaves in one picture) writes g per fragment, from its baked leaf flag.
 *
 * `selection`: the selected tree objects (Plants, Forests, any ancestor of plant meshes), read on
 * every draw, so it may be changed in place. Selecting a Host Tree selects the Climbers riding it too. `null` (default) selects every tree.
 */
export function createPlantMask(selection: readonly Object3D[] | null = null): Node<'vec4'> {
  const value = uniform(new Vector4(0, 0, 0, 1)).onObjectUpdate((frame, self) => {
    const part = plantPartOf(frame.material);
    const selected = part !== null && (selection === null || isSelected(frame.object, selection));
    // Flowers count as leaves in g (ADR 0036), so Leaf Glow covers them.
    self.value.set(part ? 1 : 0, part === 'leaves' || part === 'flowers' ? 1 : 0, selected ? 1 : 0, 1);
    return undefined;
  });
  return vec4(value.x, value.y.mul(leafMaskOf()), value.z, value.w);
}

/**
 * The MRT output that renders the tree mask ({@link createPlantMask}) next to the colour. Merge it
 * into the MRT of your own scene pass: `scenePass.setMRT(mrt({ output, normal: normalView }).merge(plantMaskMRT()))`,
 * then read it with `scenePass.getTextureNode(PLANT_MASK)`.
 */
export function plantMaskMRT(selection: readonly Object3D[] | null = null): MRTNode {
  const node = mrt({ [PLANT_MASK]: createPlantMask(selection) });
  node.setClearColor(PLANT_MASK, 0x000000, 0);
  return node;
}

/** What every Tree Effect reads: the scene colour and the tree mask (screen-space nodes). */
export interface PlantEffectInput {
  /** Scene colour (linear, before tone mapping), e.g. `scenePass.getTextureNode('output')`. */
  color: Node<'vec4'>;
  /** Tree mask texture (see {@link createPlantMask}), e.g. `scenePass.getTextureNode(PLANT_MASK)`. */
  mask: TextureNode;
  /**
   * Tree ID texture (`r32uint`, see `plantIdMRT`), e.g. `scenePass.getTextureNode(PLANT_ID)`; only
   * needed by effects that tell trees apart. Read it with exact texel loads, never filtered.
   */
  plantId?: TextureNode;
  /**
   * Part-and-Habit texture (`r32uint`, see `plantPartMRT` and `plantPixelOf`), e.g.
   * `scenePass.getTextureNode(PLANT_PART)`. Read it with exact texel loads, never filtered.
   */
  plantPart?: TextureNode;
  /**
   * Scene depth texture, e.g. `scenePass.getTextureNode('depth')`; only needed by effects that
   * compare distances (the outline's `betweenPlants`, and Inner Lines with `camera`).
   */
  depth?: TextureNode;
  /** The camera the scene pass renders with (its near and far turn `depth` into view Z). */
  camera?: Camera;
  /**
   * View-space normal texture, e.g. `scenePass.getTextureNode('normal')` (see `plantNormalMRT`, or
   * your own normal MRT); only needed by Inner Lines. Encoded as `normalEncoding` says.
   */
  normal?: TextureNode;
  /**
   * How `normal` stores the view normal: `'color'` (default) = `directionToColor(normalView)`, as in
   * an RGBA8 target; `'direction'` = the normal itself, as in a float target.
   */
  normalEncoding?: 'color' | 'direction';
}
