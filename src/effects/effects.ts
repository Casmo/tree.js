import { RenderPipeline, type Camera, type Node, type Object3D, type Renderer, type Scene } from 'three/webgpu';
import type { StyleName } from '../styles/registry';
import { glowRadius, liveLeafGlow } from './glow';
import { livePlantColorGrade } from './grade';
import type { LivePlantEffect } from './live';
import { CustomPlantEffectList, type CustomPlantEffect, type CustomPlantEffectOptions, type PlantEffectPlace } from './custom';
import type { PlantEffectInput } from './mask';
import { livePlantHighlight } from './highlight';
import { livePlantOutline } from './outline';
import { liveInnerLines } from './inner-lines';
import { plantEffectsPass, type PlantEffectsChannels, type PlantEffectsPass } from './pass';
import { SUGGESTED_PLANT_EFFECTS, type PlantEffectsSettings } from './suggested';
import { readPlantId, plantFromId } from './plant-id';
import { readPlantPart, type PlantPixel } from './plant-part';
import type { ForestPlant } from '../forest';
import type { Plant } from '../plant';

/**
 * Applies a combination of Tree Effects to `input` and returns the resulting colour node, for use in
 * your own post-processing pipeline (`pipeline.outputNode = applyPlantEffects(...)`, or feed it into
 * more effects). Order: colour grade, leaf glow, inner lines, outline, highlight (always on top).
 * Empty settings return `input.color`. `highlighted`: the trees the Highlight marks (mutable, read every frame).
 */
export function applyPlantEffects(input: PlantEffectInput, settings: PlantEffectsSettings, highlighted: readonly (Plant | ForestPlant)[] = []): Node<'vec4'> {
  return livePlantEffects(input, settings, highlighted).node;
}

/**
 * The shape of a combination: what its graph is built from (the effects that are on, the glow
 * radius, the outline's `betweenPlants` and the normal encoding of Inner Lines). Settings of the same
 * shape only differ in uniforms.
 */
export function plantEffectsShape(settings: PlantEffectsSettings, input: PlantEffectInput, custom?: CustomPlantEffectList): string {
  const outline = settings.outline ? (drawsBetweenPlants(settings) ? 'between' : 'outline') : null;
  const innerLines = settings.innerLines ? (input.normalEncoding ?? 'color') : null;
  const shape = [!!settings.grade, settings.glow ? glowRadius(settings.glow) : null, outline, innerLines, !!settings.highlight];
  const customShape = custom?.shape();
  return JSON.stringify(customShape ? [...shape, customShape] : shape);
}

/** Whether the outline is also drawn between trees: part of the shape, and it needs the Tree ID channel. */
function drawsBetweenPlants(settings: PlantEffectsSettings): boolean {
  return settings.outline?.betweenPlants === true;
}

/**
 * {@link applyPlantEffects} with every colour and number as a uniform; `update()` needs the same shape.
 * Internal (not in the /effects index): shared with the Scene Pipeline (`src/scene`). `custom`: the
 * app's own Tree Effects, built in at their places (their `update()` is the list's, not this one's).
 */
export function livePlantEffects(
  input: PlantEffectInput,
  settings: PlantEffectsSettings,
  highlighted: readonly (Plant | ForestPlant)[],
  custom?: CustomPlantEffectList,
): LivePlantEffect<PlantEffectsSettings> {
  const updates: ((settings: PlantEffectsSettings) => void)[] = [];
  let color = input.color;
  const before = (name: PlantEffectPlace): void => {
    if (custom) color = custom.buildBefore(name, { ...input, color });
  };
  before('grade');
  if (settings.grade) {
    const grade = livePlantColorGrade({ color, mask: input.mask }, settings.grade);
    updates.push((s) => grade.update(s.grade!));
    color = grade.node;
  }
  before('glow');
  if (settings.glow) {
    const glow = liveLeafGlow({ color, mask: input.mask }, settings.glow);
    updates.push((s) => glow.update(s.glow!));
    color = glow.node;
  }
  before('innerLines');
  if (settings.innerLines) {
    const lines = liveInnerLines({ ...input, color }, settings.innerLines);
    updates.push((s) => lines.update(s.innerLines!));
    color = lines.node;
  }
  before('outline');
  if (settings.outline) {
    const outline = livePlantOutline({ ...input, color }, settings.outline);
    updates.push((s) => outline.update(s.outline!));
    color = outline.node;
  }
  before('highlight');
  // Highlight last, so it always sits on top.
  if (settings.highlight) {
    const highlight = livePlantHighlight({ ...input, color }, highlighted, settings.highlight);
    updates.push((s) => highlight.update(s.highlight!));
    color = highlight.node;
  }
  before('end');
  return { node: color, update: (s) => updates.forEach((update) => update(s)) };
}

/** The suggested combination of a built-in Style, or the settings themselves; `null` = no effects. */
export type PlantEffectsChoice = StyleName | PlantEffectsSettings | null;

/** The settings of a choice; throws for an unknown Style. Internal, shared with the Scene Pipeline. */
export function resolvePlantEffects(choice: PlantEffectsChoice): PlantEffectsSettings {
  if (choice === null) return {};
  if (typeof choice !== 'string') return choice;
  const settings = (SUGGESTED_PLANT_EFFECTS as Record<string, PlantEffectsSettings | undefined>)[choice];
  if (!settings) throw new Error(`No suggested Tree Effects for Style "${choice}"`);
  return settings;
}

export interface PlantEffectsOptions {
  /** Which effects: a Style name (its suggested combination), custom settings, or `null` (none). Default: none. */
  effects?: PlantEffectsChoice;
  /**
   * The trees to outline (Trees, Forests, groups of them; mutable, read on every draw).
   * Default: every tree in the scene.
   */
  selection?: Object3D[];
  /**
   * Keeps the Tree ID channel on even when no effect needs it, for {@link PlantEffects.pick}.
   * Default: false (the channel is only rendered when an effect needs it). Whenever the Tree ID
   * channel is on (this option, `outline.betweenPlants`, `highlight`, or the low-poly suggestion),
   * the scene pass renders without MSAA: an integer target cannot be multisampled.
   */
  plantId?: boolean;
  /**
   * Keeps the part-and-Habit channel on (and the Tree ID channel with it), for {@link PlantEffects.pickPart}:
   * it tells a Climber riding a Host Tree from the Tree, whose Plant ID it shares. Default: false.
   */
  plantPart?: boolean;
  /**
   * The trees the Highlight marks (`effects: { highlight: {...} }`): Trees and Forest trees, at most
   * 64; mutable, read every frame, so hover and selection changes never recompile. Default: none
   * (a new empty list, see {@link PlantEffects.highlighted}).
   */
  highlighted?: (Plant | ForestPlant)[];
}

/**
 * The extra channels the scene pass needs for `settings` (with the `plantId` option and the channels
 * the custom effects declare). Only this set decides the scene pass's MRT: settings that need the
 * same channels keep it.
 */
export function channelsFor(
  settings: PlantEffectsSettings,
  options: Pick<PlantEffectsOptions, 'plantId' | 'plantPart'>,
  custom?: CustomPlantEffectList,
): PlantEffectsChannels {
  const declared = custom?.channels();
  const plantPart = options.plantPart === true;
  return {
    plantId: options.plantId === true || plantPart || drawsBetweenPlants(settings) || !!settings.highlight || declared?.plantId === true,
    normal: !!settings.innerLines || declared?.normal === true,
    ...(plantPart && { plantPart }),
  };
}

/** A key that is equal for equal sets of channels. */
export function channelsKey(channels: object): string {
  return Object.entries(channels)
    .filter(([, on]) => on === true)
    .map(([name]) => name)
    .sort()
    .join();
}

/**
 * A ready-made post-processing pipeline (`RenderPipeline`) with the Tree Effects: render with
 * `effects.render()` instead of `renderer.render(scene, camera)`. Switch the combination with
 * `effects.set('stylized')` (e.g. a preview). For your own pipeline, use {@link plantEffectsPass}
 * and {@link applyPlantEffects} instead.
 */
export class PlantEffects {
  readonly pipeline: RenderPipeline;
  /** The trees the Highlight marks (the `highlighted` option, or an empty list): change it in place. */
  readonly highlighted: (Plant | ForestPlant)[];
  private nodes: Node[] = [];
  private current: PlantEffectsSettings = {};
  private readonly custom = new CustomPlantEffectList();
  private graph: { shape: string; effects: LivePlantEffect<PlantEffectsSettings> } | null = null;
  private input!: { channels: string; pass: PlantEffectsPass };

  constructor(
    private readonly renderer: Renderer,
    private readonly scene: Scene,
    private readonly camera: Camera,
    private readonly options: PlantEffectsOptions = {},
  ) {
    this.pipeline = new RenderPipeline(renderer);
    this.highlighted = options.highlighted ?? [];
    this.set(options.effects ?? null);
  }

  /**
   * The scene pass (colour + tree mask, plus the channels the settings need, such as the Tree ID).
   *
   * It is replaced by a new one (a new object, the old one disposed) when {@link set} needs another
   * set of channels, and only then; read it again after such a `set()` rather than keeping it.
   * Swapping only the MRT of one PassNode is not feasible with three: a PassNode can add targets
   * (`getTexture`) but has no way to remove one, and its sample count is fixed per target, so
   * turning a channel off (or the Tree ID off, which brings MSAA back) needs a new pass. Either way
   * the scene's materials recompile, because the MRT changes; settings that need the same channels
   * keep this pass and its MRT.
   */
  get scenePass(): PlantEffectsPass {
    return this.input.pass;
  }

  /** The active combination (`{}` = none). */
  get settings(): PlantEffectsSettings {
    return this.current;
  }

  /**
   * Switches to a Style's suggested combination, custom settings, or none (`null`). With the same
   * effects on (and the same glow radius) only the colours and numbers change, without a recompile;
   * otherwise a new graph is built and the old one freed.
   */
  set(effects: PlantEffectsChoice): void {
    this.current = resolvePlantEffects(effects);
    this.rebuild();
  }

  /** The app's own Tree Effects, in the order they were added (see {@link addEffect}). */
  get customEffects(): readonly CustomPlantEffect<never>[] {
    return this.custom.effects;
  }

  /**
   * Adds a Tree Effect of the app's own (see {@link CustomPlantEffect}) with its options, at the place
   * it names among the built-in effects. It stays through {@link set} until {@link removeEffect}.
   * Builds a new graph, and a new scene pass if it declares a channel that is not on yet.
   */
  addEffect<Options>(effect: CustomPlantEffect<Options>, ...[options]: CustomPlantEffectOptions<Options>): void {
    this.custom.add(effect, options as Options);
    this.rebuild();
  }

  /** Changes the options of an added custom effect live, through its `update()` (no new graph, no recompile). */
  updateEffect<Options>(effect: CustomPlantEffect<Options>, options: Options): void {
    this.custom.update(effect, options);
  }

  /** Removes a custom effect (nothing happens if it is not added); its channels go when nothing else needs them. */
  removeEffect<Options>(effect: CustomPlantEffect<Options>): void {
    if (this.custom.remove(effect as CustomPlantEffect<never>)) this.rebuild();
  }

  /** Brings the scene pass and the graph in line with the settings and the custom effects. */
  private rebuild(): void {
    const channels = channelsFor(this.current, this.options, this.custom);
    const key = channelsKey(channels);
    if (this.input?.channels !== key) {
      // Other channels: a new scene pass (new MRT), and a new graph that reads it.
      this.disposeNodes();
      this.input?.pass.pass.dispose();
      this.input = { channels: key, pass: plantEffectsPass(this.scene, this.camera, this.options.selection ?? null, channels) };
      this.graph = null;
    }
    const shape = plantEffectsShape(this.current, this.scenePass, this.custom);
    if (this.graph?.shape === shape) {
      this.graph.effects.update(this.current);
      return;
    }
    this.disposeNodes();
    const live = livePlantEffects(this.scenePass, this.current, this.highlighted, this.custom);
    this.graph = { shape, effects: live };
    this.nodes = collectEffectNodes(live.node, this.scenePass.color);
    this.pipeline.outputNode = live.node;
    this.pipeline.needsUpdate = true;
  }

  /**
   * GPU picking: the Tree or Forest tree under a point of the canvas (CSS pixels from its top left
   * corner, as `event.offsetX/offsetY`) in the last render, or `undefined` where no tree is drawn.
   * Needs the Tree ID channel: throws when it is off (create the effects with `plantId: true`).
   */
  pick(x: number, y: number): Promise<Plant | ForestPlant | undefined> {
    const { pass, plantId } = this.scenePass;
    if (!plantId) throw new Error('PlantEffects.pick() needs the Tree ID channel: create the effects with the `plantId: true` option');
    return readPlantId(this.renderer, pass, x, y).then(plantFromId);
  }

  /**
   * GPU picking with the part and Habit at the point: the Plant or Forest tree under it (as {@link pick}),
   * which part of a Plant of which Habit the pixel shows, or `undefined` where no plant is drawn. A Climber
   * riding a Host Tree picks as its Tree (they share the Plant ID, ADR 0036), with `habit: 'climber'` on
   * the ivy's pixels. Needs the `plantPart: true` option: throws without it.
   */
  pickPart(x: number, y: number): Promise<PlantPick | undefined> {
    return pickPartOf(this.renderer, this.scenePass, 'PlantEffects', x, y);
  }

  /** Renders the scene with the effects (call instead of `renderer.render(scene, camera)`). */
  render(): void {
    this.pipeline.render();
  }

  dispose(): void {
    this.disposeNodes();
    this.scenePass.pass.dispose();
    this.pipeline.dispose();
  }

  private disposeNodes(): void {
    for (const node of this.nodes) node.dispose();
    this.nodes = [];
  }
}

/** The render-target owning nodes (blur) in an effects graph, to dispose them on change. */
export function collectEffectNodes(output: Node, stop: Node): Node[] {
  const found = new Set<Node>();
  const visit = (node: Node, seen: Set<Node>): void => {
    if (seen.has(node) || node === stop) return;
    seen.add(node);
    const n = node as Node & { isGaussianBlurNode?: boolean };
    if (n.isGaussianBlurNode) found.add(node);
    for (const child of node.getChildren()) visit(child as Node, seen);
  };
  visit(output, new Set());
  return [...found];
}

/** What {@link PlantEffects.pickPart} finds under a point: the Plant (or Forest tree), and the part and Habit drawn there. */
export interface PlantPick extends PlantPixel {
  plant: Plant | ForestPlant;
}

/** @internal `pickPart` of the effects or the Scene Pipeline (`owner` names it in the error). */
export async function pickPartOf(renderer: Renderer, scenePass: PlantEffectsPass, owner: string, x: number, y: number): Promise<PlantPick | undefined> {
  const { pass, plantPart } = scenePass;
  if (!plantPart) throw new Error(`${owner}.pickPart() needs the part channel: create it with the \`plantPart: true\` option`);
  const [id, pixel] = await Promise.all([readPlantId(renderer, pass, x, y), readPlantPart(renderer, pass, x, y)]);
  const plant = plantFromId(id);
  return plant && pixel ? { plant, ...pixel } : undefined;
}

/** Shorthand for `new PlantEffects(renderer, scene, camera, options)`. */
export function createPlantEffects(renderer: Renderer, scene: Scene, camera: Camera, options?: PlantEffectsOptions): PlantEffects {
  return new PlantEffects(renderer, scene, camera, options);
}
