// Live preview: one Plant (of any Habit) on WebGPURenderer, kept in sync with the editor store.
// A new Definition or Seed regenerates the tree; Growth, Season and retuning a Material Feature that
// stays on (Crown Normals amount, Leaf Translucency settings, Structural Occlusion strength) only write
// its uniforms.
// A Climber grows over its Preview Host (ADR 0038). A field edit makes a fresh Climber, debounced and routed
// off the main thread (createPlantAsync), with the old one on show and a "routing…" badge until it is ready.
// Switching the Preview Host is a real Re-route (setHost, with its transition), except to or from the Tree,
// which needs a fresh Climber (it Rides the Tree).
// Editing the Host's Attachment Points or Clear Zones is a Host change too: the Climber's Host takes them in place
// and a Re-route replays the Strands they touch, with its transition ("Settle now" skips it).
// Rendering is on demand (one frame per change, while the camera moves, or while a Re-route plays).
import * as THREE from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  createPlant,
  createPlantAsync,
  type AttachmentPoint,
  type ClimberDefinition,
  type Host,
  type Plant,
  type PlantDefinition,
  type StyleName,
} from '@casmo/tree.js';
import { HostOverlay } from './host-overlay';
import { previewHostScene, type PreviewHostScene } from './preview-host';
import { parseStartId } from './starts';
import { framingBox } from './framing';
import { liveInnerGlowChange } from './inner-glow';
import { liveMaterialFeatureChange } from './material-features';
import type { EditorPoint, EditorState, EditorStore } from './store';

/** How long a field edit waits for the next one before a fresh Climber is routed, milliseconds. */
export const CLIMBER_DEBOUNCE_MS = 250;

/** What a Climber on show was made for: when any of it changes, a fresh Climber is needed. */
const climberKey = (state: EditorState) => [state.definition, state.seed, state.climberMode, state.reach] as const;
const sameKey = (a: readonly unknown[], b: readonly unknown[]) => a.every((value, i) => value === b[i]);

/** The Style a Preview Host Tree is grown in: the design's own (from its start), else Low Poly. */
const hostStyle = (state: EditorState): StyleName => parseStartId(state.source)?.style ?? 'low-poly';

/** Where the sun stands (its target is the origin): only its direction matters for the light. */
const SUN_DIRECTION = new THREE.Vector3(5, 8, 3);

export type PreviewStatus = 'loading' | 'rendered' | 'error';

export interface PreviewOptions {
  /** Force WebGPURenderer's WebGL2 fallback. */
  forceWebGL?: boolean;
  /** Called whenever the status changes (after each completed render: 'rendered'). */
  onStatus?: (status: PreviewStatus, error?: Error) => void;
  /** Tells the designer something that is not an error (e.g. the own glTF is gone and the Wall stands in). */
  onNotice?: (message: string) => void;
}

export class Preview {
  readonly renderer: THREE.WebGPURenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(40, 1, 0.1, 500);
  readonly controls: OrbitControls;
  /** The Plant on show, of any Habit (replaced when the Definition or Seed changes). */
  plant: Plant | null = null;
  /** The Preview Host a Climber on show grows over (null for other Habits). */
  host: PreviewHostScene | null = null;
  /** True while a fresh Climber is being routed (the old one stays on show, with the "routing…" badge). */
  routing = false;
  /** The markers of the Attachment Points and the Clear Zone boxes (the Climber's `host.clear`). */
  readonly overlay = new HostOverlay();
  /** The Host the Climber on show was given: the Preview Host's, with the editor's points and Clear Zones. */
  liveHost: Host | undefined = undefined;
  /** The preview's sun (casts shadows only while asked to, see {@link setSunShadows}). */
  readonly sun = new THREE.DirectionalLight('#ffffff', 2.5);
  /** The camera's distance from the framed tree (see {@link frame}), in metres. */
  framingDistance = 10;
  /** Renders completed so far (handy for tests). */
  renders = 0;
  /**
   * Frames every {@link requestRender} draws at least (default 1). Temporal effects raise it: TRAA
   * keeps drawing until it has converged after a camera, Wind or tree change.
   */
  settleFrames = 1;
  /**
   * Draws one frame. Effects preview (#18) can replace this with a RenderPipeline's render.
   * May return a promise (the status turns 'rendered' once it resolves).
   */
  renderFrame: () => void | Promise<void>;

  private readonly container: HTMLElement;
  private readonly options: PreviewOptions;
  private frameRequested = false;
  /** Frames still to draw for the last {@link requestRender}. */
  private framesLeft = 0;
  /** Trees whose textures are still loading. */
  private pendingTextures = 0;
  private ready = false;
  private unsubscribe: () => void = () => {};
  private readonly framedListeners = new Set<() => void>();
  private readonly hostListeners = new Set<() => void>();
  private readonly plantListeners = new Set<() => void>();
  private readonly badge: HTMLElement;
  private readonly settleButton: HTMLButtonElement;
  /** The points and Clear Zones the Climber's Host holds now. */
  private applied: Pick<EditorState, 'points' | 'clearZones'> | null = null;
  private store: EditorStore | null = null;
  /** The state a Climber should show (the latest), and what the Climber on show was made for. */
  private desired: EditorState | null = null;
  private made: { key: ReturnType<typeof climberKey>; source: string } | null = null;
  private reconciling = false;
  private again = false;
  /** The fresh Climber being routed, to abort when the state moves on. */
  private building: AbortController | null = null;
  /** Async work in progress (a Preview Host loading, a Climber routing): the status stays 'loading'. */
  private busy = 0;
  /** Re-route transitions playing: frames are drawn continuously until they settle. */
  private animating = 0;
  /** The box the camera was framed on (the sun's shadow camera covers it). */
  private framed = new THREE.Box3(new THREE.Vector3(-5, 0, -5), new THREE.Vector3(5, 10, 5));

  constructor(container: HTMLElement, options: PreviewOptions = {}) {
    this.container = container;
    this.options = options;
    this.renderer = new THREE.WebGPURenderer({ antialias: true, forceWebGL: options.forceWebGL ?? false });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    container.appendChild(this.renderer.domElement);
    this.badge = document.createElement('div');
    this.badge.className = 'routing-badge';
    this.badge.id = 'routing-badge';
    this.badge.textContent = 'routing…';
    this.badge.hidden = true;
    container.appendChild(this.badge);
    this.settleButton = document.createElement('button');
    this.settleButton.type = 'button';
    this.settleButton.id = 'settle-now';
    this.settleButton.className = 'settle-now';
    this.settleButton.textContent = 'Settle now';
    this.settleButton.title = 'Skip the Re-route transition: show the Climber as it settles on the changed Host';
    this.settleButton.hidden = true;
    this.settleButton.addEventListener('click', () => this.settleNow());
    container.appendChild(this.settleButton);
    this.overlay.group.visible = false;
    this.renderFrame = () => this.renderer.render(this.scene, this.camera);

    this.scene.background = new THREE.Color('#cfe3f0');
    this.scene.add(new THREE.HemisphereLight('#ffffff', '#6a7a4a', 1.5));
    this.sun.position.copy(SUN_DIRECTION);
    this.scene.add(this.sun, this.sun.target);
    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(8, 48).rotateX(-Math.PI / 2),
      new THREE.MeshStandardNodeMaterial({ color: '#7da05a' }),
    );
    ground.name = 'ground';
    this.scene.add(ground, this.overlay.group);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.addEventListener('change', () => this.requestRender());
    new ResizeObserver(() => this.resize()).observe(container);
    this.resize();
  }

  /** Initialises the GPU backend. Returns 'webgpu' or 'webgl2'. */
  async init(): Promise<'webgpu' | 'webgl2'> {
    await this.renderer.init();
    this.ready = true;
    return (this.renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'webgpu' : 'webgl2';
  }

  /** The tree or Shrub on show (null while a Climber is): what the branch Sculpt tools work on. */
  get tree(): Plant<Exclude<PlantDefinition, { habit: 'climber' }>> | null {
    return this.plant && this.plant.definition.habit !== 'climber' ? (this.plant as Plant<Exclude<PlantDefinition, { habit: 'climber' }>>) : null;
  }

  /** True while a Re-route transition plays (or its routing runs) after a Host change. */
  get rerouting(): boolean {
    return this.animating > 0;
  }

  /**
   * The Attachment Points of the Preview Host as the editor shows them: the edited ones, else the ones the
   * Preview Host brings (empty until it is in).
   */
  get points(): readonly EditorPoint[] {
    return this.desired?.points ?? this.host?.presets ?? [];
  }

  /** Settle now: skips the Re-route transition, so the Climber shows at once as it settles on its Host. */
  settleNow(): void {
    if (this.plant?.definition.habit === 'climber') this.plant.settleNow();
  }

  /** Shows the store's state now and follows every change. */
  connect(store: EditorStore): void {
    this.unsubscribe();
    this.store = store;
    this.show(store.state, null);
    this.unsubscribe = store.subscribe((state, previous) => this.show(state, previous));
  }

  /** Brings the preview up to date with `state`; `previous` = what is on show now (null: nothing). */
  show(state: EditorState, previous: EditorState | null): void {
    try {
      if (state.definition.habit === 'climber') return this.showClimber(state);
      this.leaveClimber();
      const regenerate = !this.plant || !previous || state.definition !== previous.definition || state.seed !== previous.seed;
      const retune = regenerate && previous && this.plant && state.seed === previous.seed;
      const live = retune ? liveMaterialFeatureChange(previous.definition, state.definition) : null;
      const glow = retune && !live ? liveInnerGlowChange(previous.definition, state.definition) : null;
      if (glow && this.plant?.innerGlow) {
        // Retuning the Inner Glow needs no new tree either: its strengths are uniforms.
        this.plant.innerGlow = glow;
        this.plant.growth = state.growth;
        this.plant.season = state.season;
      } else if (live && this.plant) {
        // Retuning Material Features that stay on needs no new tree: their values are uniforms.
        const { crownNormals, translucency, occlusion } = live;
        if (crownNormals !== undefined) this.plant.crownNormals = crownNormals;
        if (translucency) this.plant.translucency = translucency;
        if (occlusion) this.plant.occlusionStrength = occlusion.strength;
        this.plant.growth = state.growth;
        this.plant.season = state.season;
      } else if (regenerate) {
        const tree = createPlant(state.definition, { seed: state.seed, growth: state.growth, season: state.season });
        this.swapPlant(tree);
        // Re-frame only for a new starting point, not while the designer tweaks parameters.
        if (!previous || state.source !== previous.source) this.frame(tree);
      } else {
        this.plant!.growth = state.growth;
        this.plant!.season = state.season;
      }
      this.requestRender();
    } catch (error) {
      this.options.onStatus?.('error', error instanceof Error ? error : new Error(String(error)));
    }
  }

  /** Puts `plant` on show in place of the one before (disposed), and draws again once its textures are in. */
  private swapPlant(plant: Plant): void {
    this.plant?.dispose();
    this.plant = plant;
    this.scene.add(plant);
    // A Climber's routing changes with every Re-route too (its Dormant Sculpts with it).
    const changed = () => {
      for (const listener of this.plantListeners) listener();
    };
    plant.addEventListener('rerouted', changed);
    changed();
    // Textured Styles (realistic): draw again once the images are in. Until then the status stays
    // 'loading' (see pendingTextures), so "rendered" means the tree as it really looks.
    this.pendingTextures++;
    plant.ready.then(
      () => {
        this.pendingTextures--;
        this.requestRender();
      },
      (error: unknown) => {
        this.pendingTextures--;
        if (this.plant === plant) this.options.onStatus?.('error', error instanceof Error ? error : new Error(String(error)));
        else this.requestRender();
      },
    );
  }

  /** Back to a Habit without a Host: the Preview Host goes, and a Climber still being routed is dropped. */
  private leaveClimber(): void {
    this.desired = null;
    this.building?.abort();
    this.building = null;
    this.made = null;
    this.applied = null;
    this.liveHost = undefined;
    this.overlay.group.visible = false;
    if (this.host) this.setHostScene(null);
  }

  private setHostScene(host: PreviewHostScene | null): void {
    const old = this.host;
    if (old?.object) this.scene.remove(old.object);
    this.host = host;
    if (host?.object) this.scene.add(host.object);
    for (const listener of this.hostListeners) listener();
    // The old Host is disposed once the Climber no longer reads it (after setHost, or a fresh Climber).
    if (old) queueMicrotask(() => old.dispose());
  }

  /** A Climber's state: Growth and Season at once, anything else through {@link reconcile}. */
  private showClimber(state: EditorState): void {
    this.desired = state;
    // A fresh Climber that no longer matches the state is dropped at once (a newer one follows).
    if (this.building && !sameKey(this.buildingKey!, climberKey(state))) this.building.abort();
    this.applyClimberUniforms(state);
    this.requestRender();
    void this.reconcile();
  }

  private buildingKey: ReturnType<typeof climberKey> | null = null;

  /** Growth, Season and Follow Host Season of the Climber on show (and the Host Tree's Season). */
  private applyClimberUniforms(state: EditorState): void {
    const tree = this.host?.tree;
    if (tree) tree.season = state.season;
    const plant = this.plant;
    if (!plant || plant.definition.habit !== 'climber') return;
    plant.growth = state.growth;
    plant.season = state.season;
    if (tree) plant.followHostSeason = state.followHostSeason;
  }

  /**
   * Brings the Climber on show and its Preview Host up to the latest state, one step at a time; a change that
   * comes in meanwhile is picked up by the next round.
   */
  private async reconcile(): Promise<void> {
    if (this.reconciling) {
      this.again = true;
      return;
    }
    this.reconciling = true;
    this.busy++;
    try {
      do {
        this.again = false;
        await this.reconcileOnce();
      } while (this.again);
    } catch (error) {
      this.options.onStatus?.('error', error instanceof Error ? error : new Error(String(error)));
    } finally {
      this.reconciling = false;
      this.busy--;
      this.setRouting(false);
      this.requestRender();
    }
  }

  /**
   * The Climber's Host for `state` on the Preview Host `scene`: its objects, the editor's points (or the ones it
   * brings) and the Clear Zone boxes; undefined when there is nothing (ground cover).
   */
  private buildHost(state: EditorState, scene: PreviewHostScene): Host | undefined {
    const points: readonly AttachmentPoint[] | undefined =
      state.points === null ? scene.host?.points : state.points.map(({ name, position }) => ({ name, position: [...position] as const }));
    const clear = [...this.overlay.zones];
    if (!scene.host && !points?.length && clear.length === 0) return undefined;
    return { ...scene.host, ...(points?.length && { points }), ...(clear.length && { clear }) };
  }

  /** The markers and Clear Zone boxes of `state` (on the Preview Host on show). */
  private syncOverlay(state: EditorState): void {
    this.overlay.group.visible = true;
    this.overlay.setPoints(state.points ?? this.host?.presets ?? []);
    this.overlay.setZones(state.clearZones);
  }

  /** A Host edit (points, Clear Zones): the Climber's Host takes it in place and a Re-route follows. */
  private applyHostEdits(plant: Plant, state: EditorState, scene: PreviewHostScene): void {
    const next = this.buildHost(state, scene);
    const live = this.liveHost;
    if (live && next) {
      live.points = next.points;
      live.clear = next.clear;
      plant.hostChanged();
    } else {
      this.liveHost = next;
      plant.setHost(next);
    }
  }

  private async reconcileOnce(): Promise<void> {
    const state = this.desired;
    if (!state || state.definition.habit !== 'climber') return;
    // 1. The Preview Host.
    const style = hostStyle(state);
    let hostSwitched = false;
    const wantsHost = (host: PreviewHostScene | null) => !!host && host.kind === state.previewHost && (host.kind !== 'tree' || host.style === style);
    if (!wantsHost(this.host)) {
      const scene = await previewHostScene(state.previewHost, style);
      if (this.desired?.previewHost !== state.previewHost) {
        scene?.dispose();
        this.again = true;
        return;
      }
      if (!scene) {
        // The own glTF is gone: the Wall stands in (and the session says so, ADR 0038).
        this.options.onNotice?.('Your own glTF Preview Host is not stored in this browser any more: the Wall stands in.');
        this.again = true;
        this.store?.set({ previewHost: 'wall' });
        if (this.desired === state) this.desired = { ...state, previewHost: 'wall' };
        return;
      }
      // A Climber Rides a Tree for good: to or from the Tree Preview Host it is grown afresh.
      const ridesChange = (this.host?.kind === 'tree') !== (scene.kind === 'tree') || scene.kind === 'tree';
      hostSwitched = true;
      this.setHostScene(scene);
      if (ridesChange) this.made = null;
    }
    const host = this.host!;
    this.syncOverlay(state);
    const edited = !this.applied || this.applied.points !== state.points || this.applied.clearZones !== state.clearZones;
    // 2. The Climber.
    const plant = this.plant?.definition.habit === 'climber' ? this.plant : null;
    const key = climberKey(state);
    if (plant && this.made && sameKey(this.made.key, key)) {
      if (hostSwitched) {
        // A real Re-route, with its shrink-back/grow-out transition.
        this.liveHost = this.buildHost(state, host);
        plant.setHost(this.liveHost);
        this.animateUntil(plant.settled);
      } else if (edited) {
        this.applyHostEdits(plant, state, host);
        this.animateUntil(plant.settled);
      }
      this.applied = { points: state.points, clearZones: state.clearZones };
      this.applyClimberUniforms(state);
      return;
    }
    // A field edit waits for the next one (debounced); a new start, Host or Habit does not.
    if (plant && this.made && !hostSwitched && this.made.source === state.source) {
      this.setRouting(true);
      await new Promise((resolve) => setTimeout(resolve, CLIMBER_DEBOUNCE_MS));
      if (this.desired !== state) {
        this.again = true;
        return;
      }
    }
    this.setRouting(true);
    const controller = new AbortController();
    this.building = controller;
    this.buildingKey = key;
    let fresh: Plant<ClimberDefinition>;
    const liveHost = this.buildHost(state, host);
    try {
      fresh = await createPlantAsync(state.definition as ClimberDefinition, {
        seed: state.seed,
        growth: state.growth,
        season: state.season,
        host: liveHost,
        mode: state.climberMode,
        ...(state.reach !== null && { reach: state.reach }),
        signal: controller.signal,
      });
    } catch (error) {
      if (controller.signal.aborted) {
        this.again = true;
        return;
      }
      throw error;
    } finally {
      if (this.building === controller) this.building = null;
    }
    const latest = this.desired;
    if (!latest || latest.definition.habit !== 'climber' || !sameKey(climberKey(latest), key) || this.host !== host) {
      fresh.dispose();
      this.again = true;
      return;
    }
    const reframe = !this.made || this.made.source !== latest.source || hostSwitched;
    this.swapPlant(fresh);
    this.made = { key, source: latest.source };
    this.liveHost = liveHost;
    this.applied = { points: state.points, clearZones: state.clearZones };
    // Edits made while it was routed follow as a new Host: its Host Watch may have seen the moved boxes already.
    if (latest.points !== state.points || latest.clearZones !== state.clearZones) {
      this.liveHost = undefined;
      this.again = true;
    }
    this.applyClimberUniforms(latest);
    // With the Demo Host or Tree in view (an own model may be a whole scene: the Climber only).
    if (reframe) this.frame(fresh, host.kind === 'gltf' ? null : host.object);
  }

  private setRouting(on: boolean): void {
    this.routing = on;
    this.badge.hidden = !on;
  }

  /** Draws frame after frame until `until` resolves (a Re-route and its transition). */
  private animateUntil(until: Promise<void>): void {
    this.animating++;
    this.settleButton.hidden = false;
    this.requestRender();
    void until.finally(() => {
      this.animating--;
      this.settleButton.hidden = this.animating === 0;
      this.requestRender();
    });
  }

  /**
   * Schedules `frames` frames in a row (default one, at least {@link settleFrames}; several requests
   * in the same tick draw once). The status turns 'rendered' after the last.
   */
  requestRender(frames = 1): void {
    if (!this.ready) return;
    this.options.onStatus?.('loading');
    this.framesLeft = Math.max(this.framesLeft, frames, this.settleFrames);
    this.scheduleFrame();
  }

  /** Draws the next of the frames left (one per animation frame). */
  private scheduleFrame(): void {
    if (this.frameRequested) return;
    this.frameRequested = true;
    requestAnimationFrame(() => {
      this.frameRequested = false;
      this.framesLeft--;
      Promise.resolve()
        .then(() => this.renderFrame())
        .then(
          () => {
            this.renders++;
            if (this.animating > 0) this.framesLeft = Math.max(this.framesLeft, 1);
            if (this.framesLeft > 0) this.scheduleFrame();
            else if (!this.frameRequested && this.pendingTextures === 0 && this.busy === 0) this.options.onStatus?.('rendered');
          },
          (error: unknown) => this.options.onStatus?.('error', error instanceof Error ? error : new Error(String(error))),
        );
    });
  }

  /**
   * Points the camera at the whole tree above the ground at its full size (the generated geometry; Growth is a
   * shader effect), and at `also` too where given (a Climber's Demo Host).
   */
  frame(tree: Plant, also?: THREE.Object3D | null): void {
    const box = framingBox(tree);
    if (also) box.union(framingBox(also));
    const size = box.getSize(new THREE.Vector3());
    const centre = box.getCenter(new THREE.Vector3());
    const distance = (Math.max(size.x, size.y, size.z) / 2 / Math.tan((this.camera.fov * Math.PI) / 360)) * 1.3;
    const direction = new THREE.Vector3(1, 0.35, 1).normalize();
    this.camera.position.copy(centre).addScaledVector(direction, distance);
    this.camera.near = distance / 100;
    this.camera.far = distance * 10;
    this.camera.updateProjectionMatrix();
    this.controls.target.copy(centre);
    this.controls.update();
    this.framingDistance = distance;
    this.framed = box;
    if (this.sun.castShadow) this.fitSunShadow();
    for (const listener of this.framedListeners) listener();
  }

  /** Calls `listener` whenever another Plant is on show, or a Climber's Re-route is in place; returns the unsubscribe. */
  onPlant(listener: () => void): () => void {
    this.plantListeners.add(listener);
    return () => void this.plantListeners.delete(listener);
  }

  /** Calls `listener` whenever another Preview Host scene is on show (or none); returns the unsubscribe. */
  onHostScene(listener: () => void): () => void {
    this.hostListeners.add(listener);
    return () => void this.hostListeners.delete(listener);
  }

  /** Calls `listener` after every {@link frame}; returns the unsubscribe. */
  onFramed(listener: () => void): () => void {
    this.framedListeners.add(listener);
    return () => void this.framedListeners.delete(listener);
  }

  /**
   * Lets the sun cast shadows (with the renderer's shadow map) over the framed tree, e.g. for god
   * rays, or switches that off again: then the preview renders exactly as without.
   */
  setSunShadows(on: boolean): void {
    if (this.sun.castShadow === on) return;
    this.sun.castShadow = on;
    this.renderer.shadowMap.enabled = on;
    const ground = this.scene.getObjectByName('ground');
    if (ground) ground.receiveShadow = on;
    if (on) this.fitSunShadow();
    else {
      this.sun.position.copy(SUN_DIRECTION);
      this.sun.target.position.set(0, 0, 0);
    }
    this.requestRender();
  }

  /** The sun's shadow camera around the framed box (same light direction, from far enough away). */
  private fitSunShadow(): void {
    const sphere = this.framed.getBoundingSphere(new THREE.Sphere());
    const reach = Math.max(sphere.radius, 1) * 1.2;
    // Aim at the tree's centre from far enough away, along the same direction (the same light).
    this.sun.target.position.copy(sphere.center);
    this.sun.position.copy(SUN_DIRECTION).normalize().multiplyScalar(reach * 2).add(sphere.center);
    const shadow = this.sun.shadow;
    shadow.mapSize.set(2048, 2048);
    Object.assign(shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 0.1, far: reach * 4 });
    shadow.camera.updateProjectionMatrix();
    shadow.needsUpdate = true;
  }

  private resize(): void {
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.requestRender();
  }
}
