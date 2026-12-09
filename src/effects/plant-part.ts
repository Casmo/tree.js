import type { Material, MRTNode, Node, PassNode, Renderer, Texture } from 'three/webgpu';
import { mrt, select, uniform } from 'three/tsl';
import { HABITS, type Habit } from '../definition/types';
import { climberMaskOf, leafMaskOf, PLANT_PARTS, plantPartOf, type PlantPart } from './mask';
import { integerTarget, readIntegerTarget } from './plant-id';

/** Name of the part-and-Habit output in a pass's MRT (`scenePass.getTextureNode(PLANT_PART)`), see {@link plantPartMRT}. */
export const PLANT_PART = 'plantPart';

/** What a plant pixel shows: which plant part, of a Plant of which Habit. */
export interface PlantPixel {
  part: PlantPart;
  habit: Habit;
}

/** The code a pixel of `part` of a Plant of `habit` holds in the {@link PLANT_PART} target (never 0). */
function codeOf(part: PlantPart, habit: Habit): number {
  return 1 + PLANT_PARTS.indexOf(part) + PLANT_PARTS.length * HABITS.indexOf(habit);
}

/**
 * The part and Habit a value of the {@link PLANT_PART} target stands for, `undefined` for 0 (no plant) or a
 * value that is not a code. For apps that read the target themselves; {@link readPlantPart} decodes already.
 */
export function plantPixelOf(code: number): PlantPixel | undefined {
  if (!Number.isInteger(code) || code < 1 || code > PLANT_PARTS.length * HABITS.length) return undefined;
  const i = code - 1;
  return { part: PLANT_PARTS[i % PLANT_PARTS.length]!, habit: HABITS[Math.floor(i / PLANT_PARTS.length)]! };
}

/** The Habit a tree.js material draws (`userData.plantHabit`); a material of a tree.js part without one draws a Tree. */
function habitOf(material: Material): Habit {
  const habit: unknown = material.userData.plantHabit;
  return typeof habit === 'string' && (HABITS as readonly string[]).includes(habit) ? (habit as Habit) : 'tree';
}

/**
 * TSL node: the part-and-Habit code of the fragment drawn (`uint`, see {@link plantPixelOf}), 0 for anything
 * that is not a plant. A per-object uniform decided from the drawn material, so no material is changed. An
 * Impostor card (wood and leaves in one picture) writes leaves or bark per fragment, from its leaf flag, and a
 * Dressed Variant's card the Climber's Habit on the texels its riding Climber drew.
 */
function createPlantPart(): Node<'uint'> {
  const own = uniform(0, 'uint').onObjectUpdate((frame, node) => {
    const part = plantPartOf(frame.material);
    node.value = part === null ? 0 : codeOf(part, habitOf(frame.material!));
    return undefined;
  });
  // A Dressed Variant's Impostor card pictures its riding Climber too (ADR 0036): the same part, of a Climber, on its texels.
  const asClimber = own.sub(1).mod(PLANT_PARTS.length).add(codeOf(PLANT_PARTS[0]!, 'climber'));
  const code = select(climberMaskOf().greaterThan(0.5).and(own.notEqual(0)), asClimber, own);
  // Only a leaves material may draw wood too (an Impostor card, by its leaf mask): bark is the code before leaves.
  return select(leafMaskOf().lessThan(0.5).and(code.notEqual(0)), code.sub(1), code) as Node<'uint'>;
}

/**
 * The MRT output that renders the part and Habit of each plant pixel ({@link plantPixelOf}), opt-in next to
 * the Plant ID: it lets an app tell a Climber riding a Host Tree (which shares the Tree's Plant ID, ADR 0036)
 * from the Tree. Merge it into the MRT of your scene pass and call {@link plantPartTexture} on that pass
 * afterwards, as for `plantIdMRT`; read it back with {@link readPlantPart}.
 */
export function plantPartMRT(): MRTNode {
  const node = mrt({ [PLANT_PART]: createPlantPart() });
  node.setClearColor(PLANT_PART, 0x000000, 0);
  return node;
}

/**
 * Makes the {@link PLANT_PART} target of a scene pass one unsigned integer per pixel and returns its texture,
 * as `plantIdTexture` does for the Plant ID: it also turns MSAA off on that pass. Call it once after `setMRT`.
 */
export function plantPartTexture(scenePass: PassNode): Texture {
  return integerTarget(scenePass, PLANT_PART);
}

/**
 * Reads the part and Habit under a point of the canvas (CSS pixels from its top left corner) from the last
 * render of `scenePass` (with {@link plantPartMRT} in its MRT); `undefined` off the canvas or where no plant is drawn.
 */
export async function readPlantPart(renderer: Renderer, scenePass: PassNode, x: number, y: number): Promise<PlantPixel | undefined> {
  const code = await readIntegerTarget(renderer, scenePass, PLANT_PART, x, y, 'readPlantPart: the scene pass has no part target; merge plantPartMRT() into its MRT');
  return plantPixelOf(code);
}
