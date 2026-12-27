// The Showcase: a live grove that mixes the Showcase Species in one Style, drawn with Forests
// (createForestAsync, one per Species, with Detail Levels / Impostors) through the Scene Pipeline (fog,
// AO, bloom, god rays, the Style's Tree Effects plus the Highlight). All three Habits show (ADR 0034):
// some tree Species have Variants dressed with a Climber, and a Shrub Forest fills the gaps between
// the trees. The visitor orbits it; hovering a plant Highlights it and clicking it calls `onOpen` with
// its Species, picked with the part and Habit at the pixel (pickPart), so a riding Climber, which shares
// its Host Tree's Plant ID (ADR 0036), opens its own Species.
// Nothing it builds blocks the page: the trees are generated in a Worker, each Forest is prepared over a few
// frames (forest.prepare), and the shaders are compiled in slices before the grove is drawn.
// What it draws comes from site/src/showcase-plan.ts; how much from the ShowcaseTier it is given.
import * as THREE from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createForestAsync, loadStyle, type Habit, type Forest, type ForestPlant, type StyleName, type Plant } from '@casmo/tree.js';
import { SUGGESTED_PLANT_EFFECTS, type PlantPart } from '@casmo/tree.js/effects';
import { createScenePipeline, type ScenePipeline } from '@casmo/tree.js/scene';
import { loadSpecies, type SpeciesName } from '@casmo/tree.js/species';
import { gpuBackend, type GpuBackend } from './browser';
import {
  SHOWCASE_DRESSED_SHARE,
  SHOWCASE_DRESSING,
  SHOWCASE_SEED,
  SHOWCASE_SHRUBS,
  SHOWCASE_SPECIES,
  showcaseBackdrop,
  showcaseLayout,
  showcaseOpens,
  showcaseSceneEffects,
  showcaseShrubLayout,
  type ShowcaseSpot,
  type ShowcaseTier,
} from './showcase-plan';

export interface ShowcaseOptions {
  style: StyleName;
  tier: ShowcaseTier;
  /** Every plant's Growth, 0..1. */
  growth: number;
  /** Every plant's Season, 0..1. */
  season: number;
  /** Force WebGPURenderer's WebGL2 fallback. */
  forceWebGL?: boolean;
  /** A plant was clicked (not dragged): open its Species (a riding Climber's own, not its Host Tree's). */
  onOpen?: (species: SpeciesName) => void;
}

export interface Showcase {
  readonly canvas: HTMLCanvasElement;
  readonly backend: GpuBackend;
  /** The Style on show. */
  readonly style: StyleName;
  /** The Species under the mouse (a riding Climber's own over its leaves and Strands), null when none. */
  readonly highlighted: SpeciesName | null;
  /** Number of trees on show. */
  readonly trees: number;
  /** Number of Shrubs on show. */
  readonly shrubs: number;
  /** Number of trees on show that wear a Climber (their Variant is dressed). */
  readonly dressed: number;
  /** Whether the camera still drifts (auto-rotates). */
  readonly drifting: boolean;
  /** Every plant's Growth and Season, 0..1 (each keeps its own small shift): live, and kept when the Style changes. */
  growth: number;
  season: number;
  /** Stops the slow camera drift for good (the visitor has taken over). */
  stopDrift(): void;
  /** Shows the forest in `style`; resolves once it is drawn. The last call wins. */
  setStyle(style: StyleName): Promise<void>;
  /** The Species a click at a point opens (CSS pixels from the canvas's top left), null for none. */
  speciesAt(x: number, y: number): Promise<SpeciesName | null>;
  /** A point (CSS pixels from the canvas's top left, not covered by the page) where a tree is picked, with its Species; null when no tree is found. */
  findTree(): Promise<ShowcaseFound | null>;
  /**
   * A point (as findTree) on a plant of a kind: a tree's crown, the trunk of a tree that wears a Climber, a
   * riding Climber, or a Shrub; with the Species a click there opens. null when none is found.
   */
  findPlant(kind: ShowcaseTarget): Promise<ShowcaseFound | null>;
  dispose(): void;
}

/** What findPlant looks for: a tree's crown, the trunk of a dressed tree, a riding Climber, or a Shrub. */
export type ShowcaseTarget = 'tree' | 'trunk' | 'climber' | 'shrub';

/** A point on a plant, and what a click there opens. */
export interface ShowcaseFound {
  x: number;
  y: number;
  species: SpeciesName;
  /** The part and Habit drawn there. */
  part: PlantPart;
  habit: Habit;
}

/** One Style's grove: a Forest per Species (trees, then Shrubs), its plants, and the typical tree height (metres) it is laid out by. */
interface Grove {
  style: StyleName;
  group: THREE.Group;
  forests: Forest[];
  trees: Forest[];
  shrubs: Forest[];
  height: number;
  /** Every plant's spot by its key (trees `t<i>`, Shrubs `s<i>`). */
  spots: Map<string, ShowcaseSpot>;
}

/** Variants per Species: enough variety for a few trees each, little to generate. */
const VARIANTS = 2;
/** The grove's camera, in tree heights: how far out and how high it orbits. */
const VIEW = { distance: 5.2, height: 1.1, target: 0.42 };
/** A pointer that moves less than this (CSS pixels) between down and up clicks; more is an orbit. */
const CLICK_SLOP = 6;

const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

/** The top of a Variant's crown (metres above its base). */
function crownTop(forest: Forest): number {
  return Math.max(...forest.variants.map((v) => v.data.crown.center[1] + v.data.crown.radii[1]));
}

/**
 * Builds a Style's grove without blocking the page: one Forest after another, its trees generated in a Worker and
 * its Detail Levels built over a few frames. Rejects once `signal` aborts (another Style is wanted).
 */
async function buildGrove(style: StyleName, tier: ShowcaseTier, renderer: THREE.WebGPURenderer, camera: THREE.Camera, signal: AbortSignal): Promise<Grove> {
  const climberIds = [...new Set(Object.values(SHOWCASE_DRESSING))];
  const [loaded, species, shrubSpecies, climbers] = await Promise.all([
    loadStyle(style),
    Promise.all(SHOWCASE_SPECIES.map((id) => loadSpecies(id))),
    Promise.all(SHOWCASE_SHRUBS.map((id) => loadSpecies(id))),
    Promise.all(climberIds.map((id) => loadSpecies(id))),
  ]);
  signal.throwIfAborted();
  const trees: Forest[] = [];
  const shrubs: Forest[] = [];
  const dispose = () => [...trees, ...shrubs].forEach((forest) => forest.dispose());
  // Detail Levels: the distances are set once the trees' height is known (below); a uniform update.
  const lod = tier.detailLevels ? { light: 1e4, impostor: 2e4, impostorAtlas: { frames: 8, size: 1024 } } : undefined;
  const addForest = async (to: Forest[], definition: (typeof species)[number] | (typeof shrubSpecies)[number], climber?: SpeciesName): Promise<void> => {
    // A Dressed Variant's Climber draws with the Forest's Style (ADR 0036).
    const dress = climber ? { climber: loaded.apply(climbers[climberIds.indexOf(climber)]!), share: SHOWCASE_DRESSED_SHARE } : undefined;
    const forest = await createForestAsync(loaded.apply(definition), [], { variants: VARIANTS, seed: SHOWCASE_SEED, lod, dress, signal });
    to.push(forest);
    await forest.prepare(renderer, camera);
    signal.throwIfAborted();
  };
  try {
    for (const [i, definition] of species.entries()) await addForest(trees, definition, SHOWCASE_DRESSING[SHOWCASE_SPECIES[i]!]);
    for (const definition of shrubSpecies) await addForest(shrubs, definition);
  } catch (error) {
    dispose();
    throw error;
  }
  const heights = trees.map(crownTop).sort((a, b) => a - b);
  const height = heights[Math.floor(heights.length / 2)]!;
  const forests = [...trees, ...shrubs];
  if (lod) for (const forest of forests) forest.lod = { light: height * 3.5, impostor: height * 6 };
  const spots = new Map<string, ShowcaseSpot>();
  const place = (forest: Forest, spot: ShowcaseSpot) => {
    // Shrubs keep their real size (in metres); only their spots are laid out in tree heights.
    forest.addPlant({ id: spot.id, position: [spot.x * height, 0, spot.z * height], rotation: spot.rotation, scale: spot.scale });
    spots.set(spot.id, spot);
  };
  for (const spot of showcaseLayout({ trees: tier.trees })) place(trees[SHOWCASE_SPECIES.indexOf(spot.species)]!, spot);
  for (const spot of showcaseShrubLayout({ shrubs: tier.shrubs, trees: tier.trees })) place(shrubs[SHOWCASE_SHRUBS.indexOf(spot.species)]!, spot);
  const group = new THREE.Group();
  group.name = `Showcase ${style}`;
  for (const forest of forests) {
    forest.traverse((object) => (object.castShadow = object.receiveShadow = true));
    group.add(forest);
  }
  return { style, group, forests, trees, shrubs, height, spots };
}

/** Whether a Forest plant's Variant wears a Climber. */
const wearsClimber = (forest: Forest, plant: ForestPlant) => forest.variants[plant.variant]?.climber != null;

/** A Forest plant's transform (its Forest stands at the origin). */
function placementMatrix(plant: ForestPlant): THREE.Matrix4 {
  const { position, rotation = 0, scale = 1 } = plant.placement;
  const euler = typeof rotation === 'number' ? new THREE.Euler(0, rotation, 0) : new THREE.Euler(...rotation);
  return new THREE.Matrix4().compose(new THREE.Vector3(...(position as [number, number, number])), new THREE.Quaternion().setFromEuler(euler), new THREE.Vector3(scale, scale, scale));
}

/** Up to `count` points spread over a geometry's vertices (Variant space). */
function samplePoints(geometry: THREE.BufferGeometry, count: number): THREE.Vector3[] {
  const position = geometry.getAttribute('position');
  if (!position || position.count === 0) return [];
  const step = Math.max(1, Math.floor(position.count / count));
  const points: THREE.Vector3[] = [];
  for (let i = Math.floor(step / 2); i < position.count; i += step) points.push(new THREE.Vector3().fromBufferAttribute(position, i));
  return points;
}

/** Builds the Showcase in `host` (the canvas fills it) and draws its first frame in `options.style`. */
export async function createShowcase(host: HTMLElement, options: ShowcaseOptions): Promise<Showcase> {
  const { tier } = options;
  const renderer = new THREE.WebGPURenderer({ antialias: true, forceWebGL: options.forceWebGL === true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, tier.maxPixelRatio));
  renderer.shadowMap.enabled = tier.godrays;
  const canvas = renderer.domElement;
  canvas.className = 'showcase-canvas';
  host.append(canvas);
  await renderer.init();
  const backend = gpuBackend(renderer);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color();
  const hemisphere = new THREE.HemisphereLight('#ffffff', '#5a6a40', 1);
  const sun = new THREE.DirectionalLight('#ffffff', 1);
  sun.castShadow = tier.godrays;
  sun.shadow.mapSize.set(2048, 2048);
  const groundMaterial = new THREE.MeshStandardNodeMaterial({ color: '#5f7f45', roughness: 1 });
  const ground = new THREE.Mesh(new THREE.CircleGeometry(1, 64).rotateX(-Math.PI / 2), groundMaterial);
  ground.receiveShadow = true;
  scene.add(hemisphere, sun, sun.target, ground);

  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
  const controls = new OrbitControls(camera, canvas);
  Object.assign(controls, {
    enableDamping: true,
    enableZoom: false, // the wheel scrolls the page
    enablePan: false,
    minPolarAngle: 0.9,
    maxPolarAngle: 1.45,
    autoRotate: tier.drift,
    autoRotateSpeed: 0.35,
  });
  controls.addEventListener('start', () => (controls.autoRotate = false));
  // OrbitControls claims every touch gesture (touch-action: none), but the canvas fills the first screen:
  // let vertical drags scroll the page on phones; horizontal ones still orbit.
  canvas.style.touchAction = 'pan-y';

  const highlighted: (Plant | ForestPlant)[] = [];
  /** Something changed that the camera does not know about (a Style, the Highlight, the size): draw the next frame. */
  let dirty = true;
  const setHighlight = (tree: ForestPlant | null) => {
    if (highlighted[0] === tree || (!tree && highlighted.length === 0)) return;
    highlighted.length = 0;
    if (tree) highlighted.push(tree);
    dirty = true;
  };
  const pipeline: ScenePipeline = createScenePipeline(renderer, scene, camera, { plantId: true, plantPart: true, sun, highlighted });

  const resize = () => {
    const { clientWidth: width, clientHeight: height } = host;
    if (width === 0 || height === 0) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    dirty = true;
  };
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(host);
  resize();

  let grove: Grove | null = null;
  let { growth, season } = options;
  /** The Style being built, its promise and how to give up on it. */
  let building: { style: StyleName; done: Promise<void>; abort: AbortController } | null = null;
  /** A new grove's shaders are being compiled: the canvas keeps its last picture until they are there. */
  let compiling = false;
  /** Growth and Season are plain per-plant state: no rebuild, no recompile. */
  const applyTime = (target: Grove) => {
    for (const forest of target.forests) {
      forest.growth = growth;
      forest.season = season;
    }
    dirty = true;
  };
  let highlightedSpecies: SpeciesName | null = null;

  /** Puts a freshly built grove on show: scene, lights, camera scale and Scene Effects for its Style. */
  const show = (next: Grove) => {
    const previous = grove;
    const { height, style } = next;
    const backdrop = showcaseBackdrop(style);
    (scene.background as THREE.Color).set(backdrop.sky);
    groundMaterial.color.set(backdrop.ground);
    hemisphere.intensity = backdrop.ambient;
    sun.color.set(backdrop.sunColor);
    sun.intensity = backdrop.sun;
    sun.position.set(height * 4, height * 6, -height * 3);
    sun.target.position.set(0, 0, 0);
    const reach = height * 4;
    Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: height, far: height * 16 });
    sun.shadow.camera.updateProjectionMatrix();
    ground.scale.setScalar(height * 60);
    // Keep the orbit's direction; scale it to this Style's trees.
    const direction = previous ? camera.position.clone().sub(controls.target).normalize() : new THREE.Vector3(0, VIEW.height, VIEW.distance).normalize();
    const distance = Math.hypot(VIEW.height, VIEW.distance) * height;
    controls.target.set(0, height * VIEW.target, 0);
    camera.position.copy(controls.target).addScaledVector(direction, distance);
    camera.near = height * 0.05;
    camera.far = height * 80;
    camera.updateProjectionMatrix();
    controls.update();

    scene.add(next.group);
    pipeline.set({ plantEffects: { ...SUGGESTED_PLANT_EFFECTS[style], highlight: {} }, sceneEffects: showcaseSceneEffects(style, tier, height) });
    setHighlight(null);
    highlightedSpecies = null;
    grove = next;
    applyTime(next);
    if (previous) {
      scene.remove(previous.group);
      previous.forests.forEach((forest) => forest.dispose());
    }
  };

  /** Draws a frame when the camera moved (orbit, drift, damping) or something else changed; a still Showcase costs nothing. */
  const render = () => {
    if (compiling) return;
    if (controls.update() || dirty) {
      dirty = false;
      pipeline.render();
    }
  };

  /** Builds a Style's grove, puts it on show and draws it. */
  const build = async (style: StyleName, signal: AbortSignal): Promise<void> => {
    const next = await buildGrove(style, tier, renderer, camera, signal);
    // The compile of the grove before this one still uses its Forests: never replace them under it.
    while (compiling) await nextFrame();
    if (signal.aborted) return next.forests.forEach((forest) => forest.dispose());
    compiling = true;
    try {
      show(next);
      await pipeline.compileAsync();
    } finally {
      compiling = false;
      dirty = true;
    }
    render();
    await nextFrame();
  };

  const setStyle = (style: StyleName): Promise<void> => {
    if (building?.style === style) return building.done;
    building?.abort.abort();
    building = null;
    if (grove?.style === style) return Promise.resolve();
    const abort = new AbortController();
    const done = build(style, abort.signal)
      .catch((error: unknown) => {
        if (!abort.signal.aborted) throw error; // else another Style took over: nothing went wrong
      })
      .finally(() => {
        if (building?.abort === abort) building = null;
      });
    building = { style, done, abort };
    return done;
  };

  /** The plant at a point, with what a click there opens: a riding Climber's pixels pick its Host Tree (one Plant ID) but open the Climber. */
  const pickTree = async (x: number, y: number): Promise<{ tree: ForestPlant; species: SpeciesName; part: PlantPart; habit: Habit } | null> => {
    if (!grove || compiling) return null;
    const found = await pipeline.pickPart(x, y);
    if (!found || !('key' in found.plant)) return null;
    const spot = grove.spots.get(found.plant.key);
    return spot ? { tree: found.plant, species: showcaseOpens(spot, found.habit), part: found.part, habit: found.habit } : null;
  };

  // Hover: one pick in flight at a time, for the latest pointer position.
  let hoverAt: { x: number; y: number } | null = null;
  let picking = false;
  const hover = async () => {
    if (picking) return;
    picking = true;
    while (hoverAt) {
      const { x, y } = hoverAt;
      hoverAt = null;
      const hit = await pickTree(x, y).catch(() => null);
      setHighlight(hit?.tree ?? null);
      highlightedSpecies = hit?.species ?? null;
      canvas.style.cursor = hit ? 'pointer' : '';
    }
    picking = false;
  };
  const local = (event: PointerEvent) => {
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };
  canvas.addEventListener('pointermove', (event) => {
    if (event.pointerType !== 'mouse' || event.buttons !== 0) return;
    hoverAt = local(event);
    void hover();
  });
  canvas.addEventListener('pointerleave', () => {
    hoverAt = null;
    setHighlight(null);
    highlightedSpecies = null;
    canvas.style.cursor = '';
  });
  let down: { x: number; y: number } | null = null;
  canvas.addEventListener('pointerdown', (event) => (down = local(event)));
  canvas.addEventListener('pointerup', async (event) => {
    const up = local(event);
    const start = down;
    down = null;
    if (!start || Math.hypot(up.x - start.x, up.y - start.y) > CLICK_SLOP) return;
    const hit = await pickTree(up.x, up.y).catch(() => null);
    if (hit) options.onOpen?.(hit.species);
  });

  /** The canvas point of a world point, when it is on the canvas and not under the page's overlay. */
  const onCanvas = (world: THREE.Vector3): { x: number; y: number } | null => {
    const point = world.clone().project(camera);
    if (point.z > 1) return null;
    const { clientWidth: width, clientHeight: height } = canvas;
    const x = ((point.x + 1) / 2) * width;
    const y = ((1 - point.y) / 2) * height;
    if (x < 0 || y < 0 || x >= width || y >= height) return null;
    const rect = canvas.getBoundingClientRect();
    return document.elementFromPoint(rect.left + x, rect.top + y) === canvas ? { x, y } : null;
  };

  /** Points (world space) to try on a plant for a kind, most likely first; null when the plant is not of that kind. */
  const candidates = (forest: Forest, plant: ForestPlant, kind: ShowcaseTarget, height: number): THREE.Vector3[] | null => {
    const matrix = placementMatrix(plant);
    const base = new THREE.Vector3().setFromMatrixPosition(matrix);
    switch (kind) {
      case 'tree':
        return [0.6, 0.45, 0.75, 0.3].map((up) => base.clone().setY(height * up));
      case 'trunk':
        // Low on the trunk, where the Climber's Strands are fewest: just above the ground, then higher.
        return wearsClimber(forest, plant) ? [0.12, 0.08, 0.16, 0.2, 0.05, 0.25].map((up) => base.clone().setY(height * up)) : null;
      case 'climber': {
        const climber = forest.variants[plant.variant]?.climber;
        if (!climber) return null;
        // Its leaves first (the bigger targets), then its Strands.
        const parts = [...climber.parts].sort((a, b) => Number(b.part === 'leaves') - Number(a.part === 'leaves'));
        return parts.flatMap((part) => samplePoints(part.source, 48)).map((point) => point.applyMatrix4(matrix));
      }
      case 'shrub': {
        const { crown } = forest.variants[plant.variant]!.data;
        return [0.8, 0.5, 1.1].map((k) => new THREE.Vector3(0, crown.center[1] * k, 0).applyMatrix4(matrix));
      }
    }
  };

  /** Whether a pick at a candidate point found what `kind` looks for on `plant`. */
  const matches = (hit: Awaited<ReturnType<typeof pickTree>>, plant: ForestPlant, kind: ShowcaseTarget) => {
    if (hit?.tree !== plant) return false;
    if (kind === 'trunk') return hit.habit === 'tree' && hit.part === 'bark';
    if (kind === 'climber') return hit.habit === 'climber';
    if (kind === 'shrub') return hit.habit === 'shrub';
    return true;
  };

  /** A point on a plant of a kind: the plants nearest the camera first, a few points on each. */
  async function findPlant(kind: ShowcaseTarget): Promise<ShowcaseFound | null> {
    if (!grove) return null;
    const forests = kind === 'shrub' ? grove.shrubs : grove.trees;
    const at = (plant: ForestPlant) => new THREE.Vector3(...(plant.placement.position as [number, number, number]));
    const plants = forests.flatMap((forest) => forest.plants.map((plant) => ({ forest, plant })));
    plants.sort((a, b) => at(a.plant).distanceTo(camera.position) - at(b.plant).distanceTo(camera.position));
    let tried = 0;
    for (const { forest, plant } of plants) {
      const points = candidates(forest, plant, kind, grove.height);
      if (!points) continue;
      if (++tried > 12) break;
      for (const world of points) {
        const point = onCanvas(world);
        if (!point) continue;
        const hit = await pickTree(point.x, point.y);
        if (hit && matches(hit, plant, kind)) return { ...point, species: hit.species, part: hit.part, habit: hit.habit };
      }
    }
    return null;
  }

  // Only draw while the Showcase is on screen.
  const visibility = new IntersectionObserver(([entry]) => renderer.setAnimationLoop(entry?.isIntersecting ? render : null));

  await setStyle(options.style);
  visibility.observe(host);

  return {
    canvas,
    backend,
    get style() {
      return grove?.style ?? options.style;
    },
    get highlighted() {
      return highlightedSpecies;
    },
    get trees() {
      return grove?.trees.reduce((sum, forest) => sum + forest.plants.length, 0) ?? 0;
    },
    get shrubs() {
      return grove?.shrubs.reduce((sum, forest) => sum + forest.plants.length, 0) ?? 0;
    },
    get dressed() {
      return grove?.trees.reduce((sum, forest) => sum + forest.plants.filter((plant) => wearsClimber(forest, plant)).length, 0) ?? 0;
    },
    get drifting() {
      return controls.autoRotate;
    },
    get growth() {
      return growth;
    },
    set growth(value) {
      if (value === growth) return;
      growth = value;
      if (grove) applyTime(grove);
    },
    get season() {
      return season;
    },
    set season(value) {
      if (value === season) return;
      season = value;
      if (grove) applyTime(grove);
    },
    setStyle,
    stopDrift: () => void (controls.autoRotate = false),
    speciesAt: async (x, y) => (await pickTree(x, y))?.species ?? null,
    findTree: () => findPlant('tree'),
    findPlant,
    dispose() {
      building?.abort.abort();
      renderer.setAnimationLoop(null);
      visibility.disconnect();
      resizeObserver.disconnect();
      controls.dispose();
      pipeline.dispose();
      grove?.forests.forEach((forest) => forest.dispose());
      renderer.dispose();
      canvas.remove();
    },
  };
}
