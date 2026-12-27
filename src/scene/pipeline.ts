import { RenderPipeline, type Camera, type Light, type Node, type Object3D, type Renderer, type Scene } from 'three/webgpu';
import {
  channelsFor,
  channelsKey,
  collectEffectNodes,
  livePlantEffects,
  pickPartOf,
  resolvePlantEffects,
  plantEffectsShape,
} from '../effects/effects';
import type { PlantEffectsChoice, PlantPick } from '../effects/effects';
import { CustomPlantEffectList, type CustomPlantEffect, type CustomPlantEffectOptions } from '../effects/custom';
import type { PlantEffectsSettings } from '../effects/suggested';
import { readPlantId, plantFromId } from '../effects/plant-id';
import type { LivePlantEffect } from '../effects/live';
import type { StyleName } from '../styles/registry';
import type { ForestPlant } from '../forest';
import type { Plant } from '../plant';
import { resolveSceneEffects, type SceneEffectsChoice, type SceneEffectsSettings } from './settings';
import { godraysSunProblem, warnGodraysSkipped } from './godrays';
import { liveSceneAO } from './ao';
import { liveSceneFog } from './fog';
import { liveSceneEffects, sceneEffectsNeedVelocity, sceneEffectsShape, type LiveSceneEffects } from './stack';
import { createScenePass, type ScenePass, type ScenePassChannels } from './velocity';

/**
 * Which Tree Effects and Scene Effects to render. `style` picks both of that Style's suggestions;
 * `plantEffects` and `sceneEffects` replace a whole group (a Style name, settings or `null` = none;
 * no deep merge: spread the suggestion to change part of it). Nothing set = nothing added.
 */
export interface ScenePipelineChoice {
  style?: StyleName;
  plantEffects?: PlantEffectsChoice;
  sceneEffects?: SceneEffectsChoice;
}

export interface ScenePipelineOptions extends ScenePipelineChoice {
  /** A shadow-casting light for god rays (never changed by the pipeline). */
  sun?: Light;
  /** The trees to outline (as `PlantEffectsOptions.selection`). Default: every tree. */
  selection?: Object3D[];
  /** Keeps the Tree ID channel on for {@link ScenePipeline.pick} (as `PlantEffectsOptions.plantId`). */
  plantId?: boolean;
  /** Keeps the part-and-Habit channel on for {@link ScenePipeline.pickPart} (as `PlantEffectsOptions.plantPart`). */
  plantPart?: boolean;
  /** The trees the Highlight marks (as `PlantEffectsOptions.highlighted`). */
  highlighted?: (Plant | ForestPlant)[];
  /**
   * Keeps the Wind-aware velocity channel on (`scenePass.velocity`, see `windVelocityMRT`), e.g. for
   * your own temporal effects. TRAA and motion blur turn it on by themselves.
   */
  velocity?: boolean;
}

/** The resolved settings of a Scene Pipeline (`{}` = none in a group). */
export interface ScenePipelineSettings {
  plantEffects: PlantEffectsSettings;
  sceneEffects: SceneEffectsSettings;
}

function resolveChoice(choice: ScenePipelineChoice): ScenePipelineSettings {
  const style = choice.style ?? null;
  return {
    plantEffects: resolvePlantEffects(choice.plantEffects !== undefined ? choice.plantEffects : style),
    sceneEffects: resolveSceneEffects(choice.sceneEffects !== undefined ? choice.sceneEffects : style),
  };
}

/** Nothing is on: every part is left out, `undefined` or `null` (e.g. `{ antialias: null }`). */
function isEmpty(settings: ScenePipelineSettings): boolean {
  return [settings.plantEffects, settings.sceneEffects].every((group) => Object.values(group).every((part) => part == null));
}

/** The scene pass channels the settings need (with the `plantId` and `velocity` options and the custom effects' channels). */
function channelsOf(settings: ScenePipelineSettings, options: ScenePipelineOptions, custom: CustomPlantEffectList): ScenePassChannels {
  return { ...channelsFor(settings.plantEffects, options, custom), velocity: wantsVelocity(settings, options) };
}

/** Whether the scene pass renders Wind-aware velocity (ADR 0011): only when something reads it. */
function wantsVelocity(settings: ScenePipelineSettings, options: ScenePipelineOptions): boolean {
  return options.velocity === true || sceneEffectsNeedVelocity(settings.sceneEffects);
}

/**
 * The Scene Pipeline: renders the scene with Tree Effects and Scene Effects in one `RenderPipeline`.
 * A superset of `PlantEffects` (use it instead). It never changes the renderer (tone mapping and the
 * output colour space are applied inside the pipeline). With nothing set it adds nothing: the
 * same image as `renderer.render(scene, camera)`.
 */
export class ScenePipeline {
  readonly pipeline: RenderPipeline;
  /** The trees the Highlight marks (the `highlighted` option, or an empty list): change it in place. */
  readonly highlighted: (Plant | ForestPlant)[];
  private current: ScenePipelineSettings = { plantEffects: {}, sceneEffects: {} };
  private readonly custom = new CustomPlantEffectList();
  private graph: {
    shape: string;
    tree: LivePlantEffect<PlantEffectsSettings>;
    scene: LiveSceneEffects;
    plantNodes: Node[];
    /** GTAO: its pre-pass and AO node, fed into the scene pass's lighting through its context. */
    ao: ReturnType<typeof liveSceneAO> | null;
  } | null = null;
  private input!: { channels: string; pass: ScenePass };
  /** Nothing is on (no effects, no extra channel): render with `renderer.render()` itself. */
  private passThrough = true;
  /** The pipeline's fog while it is on, and the app's `scene.fogNode` it replaced (restored when off). */
  private fog: { live: ReturnType<typeof liveSceneFog>; app: Node | null | undefined } | null = null;
  /** God rays were skipped for want of a shadow-casting sun, and that was said once. */
  private warnedSun = false;

  constructor(
    private readonly renderer: Renderer,
    private readonly scene: Scene,
    private readonly camera: Camera,
    private readonly options: ScenePipelineOptions = {},
  ) {
    this.pipeline = new RenderPipeline(renderer);
    this.highlighted = options.highlighted ?? [];
    this.set(options);
  }

  /** The scene pass; replaced (the old one disposed) when {@link set} needs another set of channels. */
  get scenePass(): ScenePass {
    return this.input.pass;
  }

  /** The active Tree Effects and Scene Effects. */
  get settings(): ScenePipelineSettings {
    return this.current;
  }

  /**
   * Switches Style or settings (the same rules as the options). With the same parts on, only
   * uniforms change (no recompile); otherwise a new graph is built and the old one freed.
   */
  set(choice: ScenePipelineChoice): void {
    this.current = resolveChoice(choice);
    this.rebuild();
  }

  /** The app's own Tree Effects, in the order they were added (see {@link addEffect}). */
  get customEffects(): readonly CustomPlantEffect<never>[] {
    return this.custom.effects;
  }

  /**
   * Adds a Tree Effect of the app's own (as `PlantEffects.addEffect()`): it runs at the place it names
   * among the built-in Tree Effects, so before every Scene Effect. It stays through {@link set} until
   * {@link removeEffect}. Builds a new graph, and a new scene pass if it declares a channel that is not on yet.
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

  /** Brings the scene pass, the graph and the fog in line with the settings and the custom effects. */
  private rebuild(): void {
    const channels = channelsKey(channelsOf(this.current, this.options, this.custom));
    if (this.input?.channels !== channels) {
      // Other channels: a new scene pass (new MRT, ADR 0009), and a new graph that reads it.
      this.disposeGraph();
      this.input?.pass.pass.dispose();
      this.input = {
        channels,
        pass: createScenePass(this.scene, this.camera, this.options.selection ?? null, channelsOf(this.current, this.options, this.custom)),
      };
    }
    const sceneEffects = this.usableSceneEffects(this.current.sceneEffects);
    this.passThrough = channels === '' && isEmpty({ ...this.current, sceneEffects }) && this.custom.effects.length === 0;
    this.setFog();
    const { ao: aoSettings } = sceneEffects;
    const shape = JSON.stringify([
      plantEffectsShape(this.current.plantEffects, this.scenePass, this.custom),
      sceneEffectsShape(sceneEffects),
      aoSettings !== undefined,
    ]);
    if (this.graph?.shape === shape) {
      this.graph.tree.update(this.current.plantEffects);
      this.graph.scene.update(sceneEffects);
      if (aoSettings) this.graph.ao?.update(aoSettings);
      return;
    }
    this.disposeGraph();
    const tree = livePlantEffects(this.scenePass, this.current.plantEffects, this.highlighted, this.custom);
    const scene = liveSceneEffects({ ...this.scenePass, color: tree.node, sun: this.options.sun }, sceneEffects);
    // AO only darkens ambient light: a pre-pass, GTAO, and its context on the scene pass's lighting.
    const ao = aoSettings ? liveSceneAO(this.scene, this.camera, aoSettings) : null;
    this.scenePass.pass.contextNode = ao?.context ?? null;
    this.scenePass.pass.needsUpdate = true;
    this.graph = { shape, tree, scene, plantNodes: collectEffectNodes(tree.node, this.scenePass.color), ao };
    this.pipeline.outputNode = scene.node;
    // Display colours from the stack (tone mapping): no output transform of the renderer's.
    this.pipeline.outputColorTransform = !scene.display;
    this.pipeline.needsUpdate = true;
  }

  /**
   * GPU picking, as `PlantEffects.pick()`: the Tree or Forest tree under a canvas point (CSS pixels)
   * in the last render. Needs the Tree ID channel (the `plantId: true` option).
   */
  pick(x: number, y: number): Promise<Plant | ForestPlant | undefined> {
    const { pass, plantId } = this.scenePass;
    if (!plantId) throw new Error('ScenePipeline.pick() needs the Tree ID channel: create the pipeline with the `plantId: true` option');
    return readPlantId(this.renderer, pass, x, y).then(plantFromId);
  }

  /**
   * GPU picking with the part and Habit, as `PlantEffects.pickPart()`: tells a Climber riding a Host Tree
   * from the Tree. Needs the part channel (the `plantPart: true` option).
   */
  pickPart(x: number, y: number): Promise<PlantPick | undefined> {
    return pickPartOf(this.renderer, this.scenePass, 'ScenePipeline', x, y);
  }

  /** Renders the scene (call instead of `renderer.render(scene, camera)`). */
  render(): void {
    // Nothing to add: exactly the app's own render (a pass + output transform rounds differently).
    if (this.passThrough) this.renderer.render(this.scene, this.camera);
    else this.pipeline.render();
  }

  /**
   * Compiles the shaders the scene needs in this pipeline (the scene pass and, with AO, its pre-pass) in slices,
   * so the page stays responsive; the next {@link render} then draws without a long stall. Call it after adding
   * plants or after {@link set}, and don't render until it resolves (a render compiles what is missing at once).
   */
  async compileAsync(): Promise<void> {
    if (this.passThrough) return void (await this.renderer.compileAsync(this.scene, this.camera));
    const ao = this.graph?.ao;
    const { pass } = this.scenePass;
    if (!ao) return pass.compileAsync(this.renderer);
    await ao.prePass.compileAsync(this.renderer);
    await ao.whileHeld(() => pass.compileAsync(this.renderer));
  }

  dispose(): void {
    this.restoreFog();
    this.disposeGraph();
    this.scenePass.pass.dispose();
    this.pipeline.dispose();
  }

  /** Fog is the one scene change (ADR 0010): take over `scene.fogNode`, remembering the app's value. */
  private setFog(): void {
    const settings = this.current.sceneEffects.fog;
    if (!settings) return this.restoreFog();
    if (this.fog) return this.fog.live.update(settings, this.scene.background);
    const live = liveSceneFog(settings, this.scene.background);
    this.fog = { live, app: this.scene.fogNode };
    this.scene.fogNode = live.node;
  }

  /** Gives `scene.fogNode` back to the app (unless the app replaced the pipeline's fog meanwhile). */
  private restoreFog(): void {
    if (!this.fog) return;
    if (this.scene.fogNode === this.fog.live.node) this.scene.fogNode = this.fog.app;
    this.fog = null;
  }

  /**
   * The Scene Effects that can run: without a shadow-casting `sun`, god rays are left out (with one
   * console warning per pipeline). Shadows and lights are never changed.
   */
  private usableSceneEffects(settings: SceneEffectsSettings): SceneEffectsSettings {
    if (!settings.godrays) return settings;
    const problem = godraysSunProblem(this.options.sun);
    if (!problem) return settings;
    if (!this.warnedSun) warnGodraysSkipped(problem);
    this.warnedSun = true;
    return { ...settings, godrays: undefined };
  }

  private disposeGraph(): void {
    if (!this.graph) return;
    for (const node of this.graph.plantNodes) node.dispose();
    this.graph.scene.dispose();
    if (this.graph.ao) {
      this.graph.ao.dispose();
      this.scenePass.pass.contextNode = null;
    }
    this.graph = null;
  }
}

/** Shorthand for `new ScenePipeline(renderer, scene, camera, options)`. */
export function createScenePipeline(renderer: Renderer, scene: Scene, camera: Camera, options?: ScenePipelineOptions): ScenePipeline {
  return new ScenePipeline(renderer, scene, camera, options);
}
