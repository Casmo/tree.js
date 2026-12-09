import { UnsignedByteType, type Camera, type Object3D, type PassNode, type Scene } from 'three/webgpu';
import { mrt, output, pass } from 'three/tsl';
import { PLANT_MASK, plantMaskMRT, type PlantEffectInput } from './mask';
import { PLANT_ID, plantIdMRT, plantIdTexture } from './plant-id';
import { PLANT_PART, plantPartMRT, plantPartTexture } from './plant-part';
import { PLANT_NORMAL, plantNormalMRT } from './inner-lines';

/**
 * The opt-in extra channels of a scene pass, next to the colour and the tree mask (which are always
 * there). Each one adds an MRT target, so leave them off unless an effect (or picking) needs them.
 */
export interface PlantEffectsChannels {
  /**
   * The Tree ID target (`plantIdMRT`), for effects that tell trees apart and for picking. Turns MSAA
   * off on the scene pass (see `plantIdTexture`).
   */
  plantId?: boolean;
  /**
   * The part-and-Habit target (`plantPartMRT`): which part of a Plant of which Habit each pixel shows, to tell
   * a Climber riding a Host Tree from the Tree it shares its Plant ID with. Turns MSAA off as well.
   */
  plantPart?: boolean;
  /** The view normal target (`plantNormalMRT`, RGBA8, the 'color' encoding), for Inner Lines. */
  normal?: boolean;
}

/** A scene pass that renders the colour, the tree mask and the chosen channels, ready for the Tree Effects. */
export interface PlantEffectsPass extends PlantEffectInput {
  pass: PassNode;
}

/**
 * Creates `pass(scene, camera)` with MRT `{ output, plantMask }` (plus the opt-in `channels`, e.g.
 * `{ plantId: true }`, `{ normal: true }`) and returns it with the texture nodes of every target (and the depth and camera) as the effects' inputs.
 * `selection`: the trees to outline (default `null` = all trees), see `createPlantMask`. If your
 * pipeline already has a scene pass, merge `plantMaskMRT` (and `plantIdMRT`) into it instead.
 */
export function plantEffectsPass(
  scene: Scene,
  camera: Camera,
  selection: readonly Object3D[] | null = null,
  channels: PlantEffectsChannels = {},
): PlantEffectsPass {
  const scenePass = pass(scene, camera);
  let outputs = mrt({ output }).merge(plantMaskMRT(selection));
  if (channels.plantId) outputs = outputs.merge(plantIdMRT());
  if (channels.plantPart) outputs = outputs.merge(plantPartMRT());
  if (channels.normal) outputs = outputs.merge(plantNormalMRT());
  scenePass.setMRT(outputs);
  scenePass.getTexture(PLANT_MASK).type = UnsignedByteType;
  const input: PlantEffectsPass = {
    pass: scenePass,
    color: scenePass.getTextureNode('output'),
    mask: scenePass.getTextureNode(PLANT_MASK),
    depth: scenePass.getTextureNode('depth'),
    camera,
  };
  if (channels.plantId) {
    plantIdTexture(scenePass);
    input.plantId = scenePass.getTextureNode(PLANT_ID);
  }
  if (channels.plantPart) {
    plantPartTexture(scenePass);
    input.plantPart = scenePass.getTextureNode(PLANT_PART);
  }
  if (channels.normal) {
    scenePass.getTexture(PLANT_NORMAL).type = UnsignedByteType;
    input.normal = scenePass.getTextureNode(PLANT_NORMAL);
    input.normalEncoding = 'color';
  }
  return input;
}
