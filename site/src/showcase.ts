// The Showcase: a live grove that mixes the Showcase Species in one Style, drawn with Forests
// (createForest, one per Species, with Detail Levels / Impostors) through the Scene Pipeline (fog,
// AO, bloom, god rays, the Style's Tree Effects plus the Highlight). The visitor orbits it; hovering
// a tree Highlights it and clicking it calls `onOpen` with its Species (Tree ID picking).
// What it draws comes from site/src/showcase-plan.ts; how much from the ShowcaseTier it is given.
import * as THREE from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createForest, loadStyle, SUGGESTED_MATERIAL_FEATURES, withMaterialFeatures, type Forest, type ForestPlant, type StyleName, type Plant } from '@casmo/tree.js';
import { SUGGESTED_PLANT_EFFECTS } from '@casmo/tree.js/effects';
import { createScenePipeline, type ScenePipeline } from '@casmo/tree.js/scene';
import { loadSpecies, type SpeciesName } from '@casmo/tree.js/species';
import { gpuBackend, type GpuBackend } from './browser';
import { SHOWCASE_SEED, SHOWCASE_SPECIES, showcaseBackdrop, showcaseLayout, showcaseSceneEffects, type ShowcaseSpot, type ShowcaseTier } from './showcase-plan';

export interface ShowcaseOptions {
  style: StyleName;
  tier: ShowcaseTier;
  /** Force WebGPURenderer's WebGL2 fallback. */
  forceWebGL?: boolean;
  /** A tree was clicked (not dragged): open its Species. */
  onOpen?: (species: SpeciesName) => void;
}

export interface Showcase {
  readonly canvas: HTMLCanvasElement;
  readonly backend: GpuBackend;
  /** The Style on show. */
  readonly style: StyleName;
  /** The Species of the Highlighted tree (under the mouse), null when none. */
  readonly highlighted: SpeciesName | null;
  /** Number of trees on show. */
  readonly trees: number;
  /** Whether the camera still drifts (auto-rotates). */
  readonly drifting: boolean;
  /** Stops the slow camera drift for good (the visitor has taken over). */
  stopDrift(): void;
  /** Shows the forest in `style`; resolves once it is drawn. The last call wins. */
  setStyle(style: StyleName): Promise<void>;
  /** The Species of the tree at a point (CSS pixels from the canvas's top left), null for none. */
  speciesAt(x: number, y: number): Promise<SpeciesName | null>;
  /** A point (CSS pixels from the canvas's top left, not covered by the page) where a tree is picked, with its Species; null when no tree is found. */
  findTree(): Promise<{ x: number; y: number; species: SpeciesName } | null>;
  dispose(): void;
}

/** One Style's grove: a Forest per Species, their trees, and the typical tree height (metres) it is laid out by. */
interface Grove {
  style: StyleName;
  group: THREE.Group;
  forests: Forest[];
  height: number;
  spots: Map<string, ShowcaseSpot>;
}

/** Variants per Species: enough variety for a few trees each, little to generate. */
const VARIANTS = 2;
/** Late summer: full crowns, ripe Fruit. */
const SEASON = 0.4;
/** The grove's camera, in tree heights: how far out and how high it orbits. */
const VIEW = { distance: 5.2, height: 1.1, target: 0.42 };
/** A pointer that moves less than this (CSS pixels) between down and up clicks; more is an orbit. */
const CLICK_SLOP = 6;

const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
const yieldToPage = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** The top of a Variant's crown (metres above its base). */
function crownTop(forest: Forest): number {
  return Math.max(...forest.variants.map((v) => v.data.crown.center[1] + v.data.crown.radii[1]));
}

async function buildGrove(style: StyleName, tier: ShowcaseTier, isCurrent: () => boolean): Promise<Grove | null> {
  const [loaded, species] = await Promise.all([loadStyle(style), Promise.all(SHOWCASE_SPECIES.map((id) => loadSpecies(id)))]);
  const layout = showcaseLayout({ trees: tier.trees });
  const forests: Forest[] = [];
  const dispose = () => forests.forEach((forest) => forest.dispose());
  // Detail Levels: the distances are set once the trees' height is known (below); a uniform update.
  const lod = tier.detailLevels ? { light: 1e4, impostor: 2e4, impostorAtlas: { frames: 8, size: 1024 } } : undefined;
  for (const definition of species) {
    if (!isCurrent()) return (dispose(), null);
    // Generating a Species' Variants takes a moment: let the page breathe in between.
    await yieldToPage();
    const tree = withMaterialFeatures(loaded.apply(definition), SUGGESTED_MATERIAL_FEATURES[style]);
    forests.push(createForest(tree, [], { variants: VARIANTS, seed: SHOWCASE_SEED, season: SEASON, lod }));
  }
  const heights = forests.map(crownTop).sort((a, b) => a - b);
  const height = heights[Math.floor(heights.length / 2)]!;
  if (lod) for (const forest of forests) forest.lod = { light: height * 3.5, impostor: height * 6 };
  const spots = new Map<string, ShowcaseSpot>();
  for (const spot of layout) {
    const forest = forests[SHOWCASE_SPECIES.indexOf(spot.species)]!;
    forest.addPlant({ id: spot.id, position: [spot.x * height, 0, spot.z * height], rotation: spot.rotation, scale: spot.scale });
    spots.set(spot.id, spot);
  }
  await Promise.all(forests.map((forest) => forest.ready));
  if (!isCurrent()) return (dispose(), null);
  const group = new THREE.Group();
  group.name = `Showcase ${style}`;
  for (const forest of forests) {
    forest.traverse((object) => (object.castShadow = object.receiveShadow = true));
    group.add(forest);
  }
  return { style, group, forests, height, spots };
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
  const pipeline: ScenePipeline = createScenePipeline(renderer, scene, camera, { plantId: true, sun, highlighted });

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
  let wanted: StyleName = options.style;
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
    dirty = true;
    // The Impostors are baked a moment later: draw the far trees again with them.
    void Promise.all(next.forests.map((forest) => forest.lodReady)).then(() => (dirty = true));
    if (previous) {
      scene.remove(previous.group);
      previous.forests.forEach((forest) => forest.dispose());
    }
  };

  /** Draws a frame when the camera moved (orbit, drift, damping) or something else changed; a still Showcase costs nothing. */
  const render = () => {
    if (controls.update() || dirty) {
      dirty = false;
      pipeline.render();
    }
  };

  const setStyle = async (style: StyleName): Promise<void> => {
    wanted = style;
    if (grove?.style === style) return;
    const next = await buildGrove(style, tier, () => wanted === style);
    if (!next) return;
    show(next);
    // Two frames: the first compiles the new materials and effects.
    for (let i = 0; i < 2; i++) {
      dirty = true;
      render();
      await nextFrame();
    }
  };

  const pickTree = async (x: number, y: number): Promise<{ tree: ForestPlant; species: SpeciesName } | null> => {
    if (!grove) return null;
    const found = await pipeline.pick(x, y);
    if (!found || !('key' in found)) return null;
    const spot = grove.spots.get(found.key);
    return spot ? { tree: found, species: spot.species } : null;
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
      return grove?.spots.size ?? 0;
    },
    get drifting() {
      return controls.autoRotate;
    },
    setStyle,
    stopDrift: () => void (controls.autoRotate = false),
    speciesAt: async (x, y) => (await pickTree(x, y))?.species ?? null,
    async findTree() {
      if (!grove) return null;
      // The trees nearest the camera first, tried at a few heights up the crown.
      const trees = grove.forests.flatMap((forest) => forest.plants);
      const at = (tree: ForestPlant) => new THREE.Vector3(...(tree.placement.position as [number, number, number]));
      trees.sort((a, b) => at(a).distanceTo(camera.position) - at(b).distanceTo(camera.position));
      const { clientWidth: width, clientHeight: height } = canvas;
      for (const tree of trees.slice(0, 12)) {
        for (const up of [0.6, 0.45, 0.75, 0.3]) {
          const point = at(tree).setY(grove.height * up).project(camera);
          const x = ((point.x + 1) / 2) * width;
          const y = ((1 - point.y) / 2) * height;
          if (x < 0 || y < 0 || x >= width || y >= height) continue;
          // Not under the overlay's text or Style strip.
          const rect = canvas.getBoundingClientRect();
          if (document.elementFromPoint(rect.left + x, rect.top + y) !== canvas) continue;
          const hit = await pickTree(x, y);
          if (hit?.tree === tree) return { x, y, species: hit.species };
        }
      }
      return null;
    },
    dispose() {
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
