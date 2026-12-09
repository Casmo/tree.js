// The Viewer on a Species Page: one live plant on WebGPURenderer (WebGL2 fallback built in), orbit
// and zoom, a slow auto-rotate until the visitor first touches it. `show(state)` brings it up to date:
// a new Style or Seed regenerates the plant, and so does a Climber's Host or Climber Mode (a Climber is
// grown afresh over the Wall, the Trellis or a Catalogue Oak, ADR 0034: no live Re-route); Growth, Season,
// Time of Day, Wind, Fruit, Flowers and Snow Cover only write live properties and uniforms. Drawn on demand
// (one frame per change) except while it auto-rotates, the camera glides or the plant sways in the Wind.
import * as THREE from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createPlantAsync, loadStyle, Wind, type Habit, type Plant } from '@casmo/tree.js';
import { loadSpecies } from '@casmo/tree.js/species';
import { Snow, snowCoverHooks } from '@casmo/tree.js/weather';
import { gpuBackend, type GpuBackend } from './browser';
import { timeOfDay } from './time-of-day';
import { viewerHostScene, type ViewerHostScene } from './viewer-host';
import type { ViewerState } from './viewer-state';

export type ViewerStatus = 'loading' | 'ready' | 'error';

/** The Wind's strength while the Wind toggle is on: a light breeze. */
export const VIEWER_WIND_STRENGTH = 0.5;

/** The box a camera frames a tree by: its bounding box cut off at the ground (Roots stay out of view). */
function framingBox(object: THREE.Object3D): THREE.Box3 {
  const box = new THREE.Box3().setFromObject(object);
  if (box.max.y > 0) box.min.y = Math.max(box.min.y, 0);
  return box;
}

export interface ViewerOptions {
  /** Called whenever the status changes ('ready' = the current state's tree is drawn, textures and all). */
  onStatus?: (status: ViewerStatus, error?: Error) => void;
  /** Slowly turn around the tree until the first touch (off for reduced motion). Default true. */
  autoRotate?: boolean;
  /** The Species' Habit: a Climber grows over the state's Host, in its Climber Mode. Default 'tree'. */
  habit?: Habit;
}


export class Viewer {
  readonly renderer: THREE.WebGPURenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(35, 1, 0.1, 500);
  readonly controls: OrbitControls;
  /** The scene's sun (Time of Day moves it). */
  readonly sun = new THREE.DirectionalLight('#fff6e8', 2.6);
  /** The sky light (Time of Day tints it). */
  readonly sky = new THREE.HemisphereLight('#dceaf5', '#4a5a34', 1.4);
  /** The Wind the tree sways with (the Wind toggle sets its strength). */
  readonly wind = new Wind({ direction: [1, 0, 0.4], strength: 0 });
  /** The Snow Cover amount (the Snow slider), followed by the tree's Snow Cover hooks. */
  readonly snow = new Snow();
  /** The plant on show (replaced when the Style or Seed changes, or a Climber's Host or Climber Mode). */
  plant: Plant | null = null;
  /** The Host the Climber on show grows over (null for the other Habits). */
  host: ViewerHostScene | null = null;
  /** Plants generated so far: Growth and Season never add one, a Style or Seed change does. */
  generations = 0;
  /** Frames drawn so far. */
  renders = 0;

  private readonly options: ViewerOptions;
  private readonly ground: THREE.Mesh;
  private readonly snowCover = snowCoverHooks({ snow: this.snow });
  /** Unit vectors to the light (sun or moon) and the tree's centre and distance, to place the light. */
  private readonly lightDirection = new THREE.Vector3(5, 8, 3).normalize();
  private readonly focus = { centre: new THREE.Vector3(), distance: 10 };
  /** What is on show (or being loaded): the last state passed to {@link show}. */
  private shown: ViewerState | null = null;
  /** Bumped by every regeneration, so a slow Style download never replaces a newer tree. */
  private generation = 0;
  /** The Style the Tree Host was grown in. */
  private hostStyle: ViewerState['style'] | null = null;
  /** Aborts the Climber route of a regeneration a newer one has overtaken. */
  private building: AbortController | null = null;
  private loading = false;
  private dirty = false;
  private started = false;

  constructor(container: HTMLElement, options: ViewerOptions = {}) {
    this.options = options;
    this.renderer = new THREE.WebGPURenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    container.appendChild(this.renderer.domElement);

    this.scene.background = new THREE.Color('#bcd3e2');
    this.scene.add(this.sky, this.sun, this.sun.target);
    this.ground = new THREE.Mesh(new THREE.CircleGeometry(1, 64).rotateX(-Math.PI / 2), new THREE.MeshStandardNodeMaterial({ color: '#5f7d43' }));
    this.ground.name = 'ground';
    this.scene.add(this.ground);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.enablePan = false;
    this.controls.maxPolarAngle = Math.PI * 0.495;
    this.controls.autoRotate = options.autoRotate ?? true;
    this.controls.autoRotateSpeed = 0.6;
    this.controls.listenToKeyEvents(this.renderer.domElement);
    this.controls.addEventListener('change', () => (this.dirty = true));
    // The first touch (drag, pinch, scroll, arrow key) stops the auto-rotate for good.
    this.controls.addEventListener('start', () => (this.controls.autoRotate = false));
    new ResizeObserver(() => this.resize()).observe(container);
  }

  /** Whether the camera still turns by itself. */
  get autoRotating(): boolean {
    return this.controls.autoRotate;
  }

  /** Initialises the GPU backend and starts drawing. Returns 'webgpu' or 'webgl2'. */
  async init(): Promise<GpuBackend> {
    await this.renderer.init();
    this.resize();
    this.started = true;
    this.renderer.setAnimationLoop(() => this.tick());
    return gpuBackend(this.renderer);
  }

  /** Stops drawing for good and frees the GPU resources; the canvas leaves the page. */
  dispose(): void {
    this.started = false;
    this.generation++;
    this.building?.abort();
    this.renderer.setAnimationLoop(null);
    this.controls.dispose();
    this.plant?.dispose();
    this.plant = null;
    this.host?.dispose();
    this.host = null;
    this.renderer.domElement.remove();
    this.renderer.dispose();
  }

  /** Whether the Species on show is a Climber. */
  get climber(): boolean {
    return this.options.habit === 'climber';
  }

  /**
   * Brings the Viewer up to date with `state`: regenerates for a new Species, Style or Seed (and a Climber's
   * Host or Climber Mode), else only sets live properties.
   */
  show(state: ViewerState): void {
    const previous = this.shown;
    this.shown = state;
    this.setEnvironment(state);
    const regrow =
      !previous ||
      state.species !== previous.species ||
      state.style !== previous.style ||
      state.seed !== previous.seed ||
      (this.climber && (state.host !== previous.host || state.mode !== previous.mode));
    if (regrow) void this.regenerate(state);
    else if (this.plant) this.setLive(this.plant, state);
  }

  /** Growth, Season, Fruit and Flowers on the plant (and Growth and Season on its Host Tree). */
  private setLive(plant: Plant, state: ViewerState): void {
    for (const shown of [plant, this.host?.tree]) {
      if (!shown) continue;
      shown.growth = state.growth;
      shown.season = state.season;
    }
    plant.fruit.visible = state.fruit;
    plant.flowers.visible = state.flowers;
    this.dirty = true;
  }

  /** Time of Day (sun or moon, sky, background), Wind and Snow Cover: scene-wide, kept across trees. */
  private setEnvironment(state: ViewerState): void {
    const look = timeOfDay(state.timeOfDay);
    this.lightDirection.fromArray(look.light.direction);
    this.sun.color.set(look.light.color);
    this.sun.intensity = look.light.intensity;
    this.sky.color.set(look.sky.color);
    this.sky.groundColor.set(look.sky.ground);
    this.sky.intensity = look.sky.intensity;
    (this.scene.background as THREE.Color).set(look.background);
    this.placeLight();
    this.wind.strength = state.wind ? VIEWER_WIND_STRENGTH : 0;
    this.snow.amount = state.snow;
    this.dirty = true;
  }

  /** Puts the direct light on the tree's side its direction says, far enough to light all of it. */
  private placeLight(): void {
    this.sun.position.copy(this.focus.centre).addScaledVector(this.lightDirection, this.focus.distance);
    this.sun.target.position.copy(this.focus.centre);
  }

  private async regenerate(state: ViewerState): Promise<void> {
    const generation = ++this.generation;
    this.building?.abort();
    const building = (this.building = new AbortController());
    this.setLoading(true);
    /** The Host scene made for this regeneration, until it is on show. */
    let host: ViewerHostScene | null = null;
    try {
      const [style, species] = await Promise.all([loadStyle(state.style), loadSpecies(state.species)]);
      if (generation !== this.generation) return;
      // Growth and Season as they are now: the visitor may have moved a slider while the Style loaded.
      const look = () => ({ growth: this.shown!.growth, season: this.shown!.season, wind: this.wind, shaderHooks: this.snowCover });
      if (species.habit === 'climber') {
        // The Host on show is kept when it is the same (a new Seed or Climber Mode); the Tree only in the same Style.
        const current = this.host;
        const same = current && current.kind === state.host && (state.host !== 'tree' || this.hostStyle === state.style);
        host = same ? current : await viewerHostScene(state.host, style, look());
        if (generation !== this.generation) return;
      }
      const plant = await createPlantAsync(style.apply(species), {
        seed: state.seed,
        ...look(),
        ...(host && { host: host.host, mode: state.mode, watchHost: false }),
        signal: building.signal,
      });
      if (generation !== this.generation) {
        plant.dispose();
        return;
      }
      const now = this.shown!;
      const first = !this.plant;
      this.plant?.dispose();
      this.plant = plant;
      if (host !== this.host) {
        if (this.host) {
          this.scene.remove(this.host.object);
          this.host.dispose();
        }
        if (host) this.scene.add(host.object);
        this.host = host;
        this.hostStyle = state.style;
      }
      host = null; // on show now: disposed with the next one
      this.setLive(plant, now);
      this.generations++;
      this.scene.add(plant);
      // Frame the camera on the first plant, and when a new Style changes the plant's size a lot (painterly).
      this.frame(plant, first);
      await plant.ready;
      if (generation !== this.generation) return;
      this.setLoading(false);
    } catch (error) {
      if (generation !== this.generation) return;
      this.options.onStatus?.('error', error instanceof Error ? error : new Error(String(error)));
    } finally {
      // A Host scene made for a regeneration that was overtaken (or failed) never goes on show.
      if (host && host !== this.host) host.dispose();
    }
  }

  private setLoading(loading: boolean): void {
    this.loading = loading;
    this.dirty = true;
    if (loading) this.options.onStatus?.('loading');
  }

  /** Points the camera at the whole plant (a Climber with its whole Host); keeps the visitor's viewing angle unless `reset`. */
  private frame(plant: Plant, reset: boolean): void {
    const box = framingBox(plant);
    if (this.host) box.union(framingBox(this.host.object));
    const size = box.getSize(new THREE.Vector3());
    const centre = box.getCenter(new THREE.Vector3());
    const distance = (Math.max(size.x, size.y, size.z) / 2 / Math.tan((this.camera.fov * Math.PI) / 360)) * 1.25;
    // A Climber is seen from the front of its Host, a little to the side.
    const start = this.climber ? new THREE.Vector3(0.5, 0.3, 1) : new THREE.Vector3(1, 0.3, 1);
    const direction = reset ? start.normalize() : this.camera.position.clone().sub(this.controls.target).normalize();
    this.camera.position.copy(centre).addScaledVector(direction, distance);
    this.camera.near = distance / 100;
    this.camera.far = distance * 10;
    this.camera.updateProjectionMatrix();
    this.controls.target.copy(centre);
    this.controls.minDistance = distance * 0.3;
    this.controls.maxDistance = distance * 2.5;
    this.controls.update();
    const radius = Math.max(size.x, size.z) * 0.75 + 1;
    this.ground.scale.setScalar(radius);
    this.focus.centre.copy(centre);
    this.focus.distance = distance;
    this.placeLight();
    this.dirty = true;
  }

  private resize(): void {
    const canvas = this.renderer.domElement.parentElement;
    if (!canvas) return;
    const { clientWidth: width, clientHeight: height } = canvas;
    if (width === 0 || height === 0) return;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.dirty = true;
  }

  /** One animation frame: moves the camera (auto-rotate, damping) and draws when anything changed. */
  private tick(): void {
    if (!this.started) return;
    this.controls.update();
    // Swaying in the Wind (and an Inner Glow's pulse, on the Wind clock) needs every frame.
    if (this.wind.strength > 0) this.dirty = true;
    if (!this.dirty || !this.plant) return;
    this.dirty = false;
    this.renderer.render(this.scene, this.camera);
    this.renders++;
    if (!this.loading) this.options.onStatus?.('ready');
  }
}
