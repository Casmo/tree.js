// Performance bench for the README's Performance section (run by scripts/performance/run.mjs on a real GPU).
// One scene per page load, measured over a fixed number of frames:
//   ?scene=forest   a Forest of one Species (trees or shrubs), `&dress=1` puts ivy on half its Variants
//   ?scene=plants   `count` single Plants (createPlant), each its own geometry and draw calls
//   ?scene=ivy      `count` walls, each with its own Climber (common ivy) routed over it
// Common: &species=<id> &style=<name> &count=<n> &lod=0|1 &anim=none|season|grow (grow = Growth and Season)
//         &cull=1 (lod.cull: leave out trees outside the view)
//         &features=suggested (the Style's SUGGESTED_MATERIAL_FEATURES)
//         &frames=<n> &spacing=<m>
// Frame time = from the animation update (Growth/Season setters) until the GPU has finished the frame
// (`queue.onSubmittedWorkDone`), so it holds the CPU cost of animating too; `update` is that part alone.
import * as THREE from 'three/webgpu';
import { createForest, createPlant, createRandom, loadStyle, SUGGESTED_MATERIAL_FEATURES, withMaterialFeatures, type Forest, type ForestPlacement, type Plant, type PlantDefinition, type StyleName } from '@casmo/tree.js';
import { loadSpecies, type SpeciesName } from '@casmo/tree.js/species';
import { drawnTriangles, frameStats, type FrameStats } from '../../examples/large-forest/stats';

interface BenchResult {
  status: 'loading' | 'done' | 'error';
  error?: string;
  adapter?: string;
  query?: string;
  buildMs?: number;
  frameTime?: FrameStats;
  update?: FrameStats;
  drawCalls?: number;
  triangles?: number;
  levels?: { full: number; light: number; impostor: number };
}
declare global {
  interface Window {
    bench: BenchResult;
  }
}
window.bench = { status: 'loading' };

const params = new URLSearchParams(location.search);
const num = (name: string, fallback: number) => Number(params.get(name) ?? fallback);
const kind = params.get('scene') ?? 'forest';
const count = num('count', 1000);
const frames = num('frames', 60);
const lod = params.get('lod') === '1';
const anim = params.get('anim') ?? 'none';
const spacing = num('spacing', kind === 'ivy' ? 6 : 5);
const statusEl = document.getElementById('status')!;

const nextFrame = () => new Promise<number>((done) => requestAnimationFrame(done));

function grid(n: number, step: number): { x: number; z: number }[] {
  const side = Math.ceil(Math.sqrt(n));
  const jitter = createRandom(99);
  return Array.from({ length: n }, (_, i) => ({
    x: ((i % side) - (side - 1) / 2) * step + jitter.range(-0.3, 0.3) * step,
    z: (Math.floor(i / side) - (side - 1) / 2) * step + jitter.range(-0.3, 0.3) * step,
  }));
}

async function main(): Promise<void> {
  const renderer = new THREE.WebGPURenderer({ antialias: true });
  renderer.setPixelRatio(1);
  renderer.setSize(innerWidth, innerHeight);
  document.body.appendChild(renderer.domElement);
  await renderer.init();
  const device = (renderer.backend as { device?: GPUDevice }).device!;
  const adapterInfo = (renderer.backend as { adapter?: GPUAdapter }).adapter?.info;

  const extent = Math.ceil(Math.sqrt(count)) * spacing;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#cfe3f0');
  scene.add(new THREE.HemisphereLight('#ffffff', '#6a7a4a', 1.5));
  const sun = new THREE.DirectionalLight('#ffffff', 2.5);
  sun.position.set(5, 8, 3);
  scene.add(sun);
  scene.add(new THREE.Mesh(new THREE.PlaneGeometry(extent + 80, extent + 80).rotateX(-Math.PI / 2), new THREE.MeshStandardNodeMaterial({ color: '#7da05a' })));

  // As examples/large-forest: inside the forest's edge, above the crowns, looking across it.
  const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.5, Math.max(extent * 1.5, 200));
  const radius = Math.max(extent * 0.35, 12);
  camera.position.set(radius * 0.7, Math.max(12, Math.min(24, extent * 0.2)), radius * 0.7);
  camera.lookAt(-radius * 0.2, 0, -radius * 0.2);
  // &eye=<m>: a low camera looking towards the horizon (for screenshots, not for the measured runs).
  if (params.has('eye')) {
    const edge = extent / 2 + num('back', 20);
    camera.position.set(edge * 0.15, num('eye', 8), edge);
    camera.lookAt(0, num('eye', 8) * 0.7, 0);
  }

  const styleName = (params.get('style') ?? 'realistic') as StyleName;
  const style = await loadStyle(styleName);
  const withFeatures = (definition: PlantDefinition) => (params.get('features') === 'suggested' ? withMaterialFeatures(definition, SUGGESTED_MATERIAL_FEATURES[styleName]) : definition);
  const start = performance.now();
  let forest: Forest | null = null;
  const plants: Plant[] = [];
  const spots = grid(count, spacing);

  if (kind === 'forest') {
    const species = await loadSpecies((params.get('species') ?? 'oak') as SpeciesName);
    const placements: ForestPlacement[] = spots.map(({ x, z }, i) => ({ id: i, position: [x, 0, z], rotation: (i * 2.399) % (Math.PI * 2), scale: 0.85 + ((i * 0.618) % 0.3) }));
    const dress = params.get('dress') === '1' ? { climber: style.apply(await loadSpecies('common-ivy')), share: 0.5 } : undefined;
    forest = createForest(withFeatures(style.apply(species)), placements, { variants: num('variants', 4), seed: 1, season: num('season', 0.4), lod: lod || undefined, ...(dress && { dress }) });
    if (params.get('cull') === '1') forest.lod = { cull: true };
    await forest.ready;
    scene.add(forest);
  } else if (kind === 'plants') {
    const definition = withFeatures(style.apply(await loadSpecies((params.get('species') ?? 'oak') as SpeciesName)));
    for (const [i, { x, z }] of spots.entries()) {
      const plant = createPlant(definition, { seed: i + 1, season: 0.4 });
      plant.position.set(x, 0, z);
      plants.push(plant);
    }
    await Promise.all(plants.map((p) => p.ready));
    scene.add(...plants);
  } else if (kind === 'ivy') {
    const definition = style.apply(await loadSpecies('common-ivy'));
    const wallMaterial = new THREE.MeshStandardNodeMaterial({ color: '#b9a48a' });
    for (const [i, { x, z }] of spots.entries()) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(4, 3, 0.3), wallMaterial);
      wall.position.set(x, 1.5, z - 0.3);
      wall.updateMatrixWorld();
      const ivy = createPlant(definition, { seed: i + 1, season: 0.4, host: { objects: [wall] }, worker: false });
      ivy.position.set(x, 0, z);
      scene.add(wall);
      plants.push(ivy);
    }
    await Promise.all(plants.map((p) => p.ready));
    scene.add(...plants);
  }

  renderer.render(scene, camera);
  if (forest && lod) await forest.lodReady;
  for (let i = 0; i < 3; i++) {
    await nextFrame();
    renderer.render(scene, camera);
    await device.queue.onSubmittedWorkDone();
  }
  const buildMs = performance.now() - start;

  const times: number[] = [];
  const updates: number[] = [];
  let counted = { drawCalls: 0, triangles: 0 };
  for (let i = 0; i < frames; i++) {
    await nextFrame();
    const t0 = performance.now();
    const season = (0.4 + i / 120) % 1;
    const growth = anim === 'grow' ? 0.5 + 0.5 * Math.abs(Math.sin(i / 20)) : 1;
    if (anim !== 'none') {
      if (forest) {
        forest.season = season;
        if (anim === 'grow') forest.growth = growth;
      }
      for (const plant of plants) {
        plant.season = season;
        if (anim === 'grow') plant.growth = growth;
      }
    }
    const t1 = performance.now();
    renderer.render(scene, camera);
    counted = { drawCalls: renderer.info.render.drawCalls, triangles: renderer.info.render.triangles };
    await device.queue.onSubmittedWorkDone();
    times.push(performance.now() - t0);
    updates.push(t1 - t0);
  }

  let { drawCalls, triangles } = counted;
  let levels: BenchResult['levels'];
  if (forest && forest.lodActive) {
    for (const variant of forest.variants) {
      if (!variant.levels) continue;
      drawCalls += variant.levels.meshes.length;
      triangles += drawnTriangles(new Uint32Array(await renderer.getArrayBufferAsync(variant.levels.drawArguments)));
    }
    const [full, light, impostor] = await forest.detailLevelCounts(renderer);
    levels = { full: full!, light: light!, impostor: impostor! };
  }
  window.bench = {
    status: 'done',
    adapter: adapterInfo ? `${adapterInfo.vendor} ${adapterInfo.architecture}` : 'unknown',
    query: location.search,
    buildMs,
    frameTime: frameStats(times),
    update: frameStats(updates),
    drawCalls,
    triangles,
    ...(levels && { levels }),
  };
  statusEl.textContent = JSON.stringify(window.bench);
}

main().catch((error: unknown) => {
  window.bench = { status: 'error', error: error instanceof Error ? `${error.message}\n${error.stack}` : String(error) };
  statusEl.textContent = window.bench.error!;
});
