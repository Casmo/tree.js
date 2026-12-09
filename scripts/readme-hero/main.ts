// The README hero: a slow 20 second, 60 fps loop of every Species in the collection (29 Trees in staggered
// rows, tallest at the back, and the 2 Shrubs and the 6 Climbers on walls and trellises in front) in the
// realistic Style, lit by a low sun through the realistic Scene Pipeline, with an npm / GitHub style banner
// on top (index.html, banner.css). The camera stands still; the garden grows from nothing in spring, goes
// through one whole year and is taken back at the end of winter, while the Wind clock swings, all periodic
// in the loop (timeline.ts), so the video repeats without a seam.
// Captured frame by frame by scripts/readme-hero/capture.mjs (or played live with ?live=1).
// Query parameters: ?live=1 plays in real time; ?t=<s> shows one moment; ?banner=0 hides the banner
// (the plain background); ?style=<name> another Style (default realistic).
// The page exposes window.readmeHero: once status is 'ready', `frames` and `fps`, and `show(i)` draws frame i.
import * as THREE from 'three/webgpu';
import { float, mix, positionLocal, uniform } from 'three/tsl';
import { realisticLook } from './look';
import { attachmentPointsFrom, createPlant, sceneWind, type Plant, type PlantStyle } from '@casmo/tree.js';
import { loadSpecies, speciesNames, type SpeciesName } from '@casmo/tree.js/species';
import { loadStyle, type StyleName } from '../../src/styles/registry';
import { demoHost } from '../../site/src/demo-hosts';
import { framingBox } from '../../examples/framing';
import { cameraAt, DURATION, FPS, FRAMES, growthAt, layout, seasonAt, shownHeight, windTimeAt, type Spot } from './timeline';

declare global {
  interface Window {
    readmeHero: { status: 'loading' | 'ready' | 'error'; frames?: number; fps?: number; error?: string; show?: (frame: number) => Promise<void> };
  }
}

window.readmeHero = { status: 'loading' };
const params = new URLSearchParams(location.search);
if (params.get('banner') === '0') document.getElementById('banner')!.classList.add('hidden');

/** Which Climber goes on which Demo Host: Twiners and the rose on a trellis, the self-clingers on a bare wall. */
const CLIMBER_HOSTS: Record<string, 'wall' | 'trellis'> = {
  'boston-ivy': 'wall',
  'common-ivy': 'wall',
  'virginia-creeper': 'wall',
  'chinese-wisteria': 'trellis',
  'clematis-montana': 'trellis',
  'climbing-rose': 'trellis',
};

async function main(): Promise<void> {
  const styleName = (params.get('style') ?? 'realistic') as StyleName;
  const style: PlantStyle = await loadStyle(styleName);

  const renderer = new THREE.WebGPURenderer({ antialias: false });
  renderer.setPixelRatio(1);
  renderer.setSize(innerWidth, innerHeight);
  document.body.prepend(renderer.domElement);
  await renderer.init();

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.1, 700);

  // The ground: green round the garden, a little colour noise, tinted by the Season.
  const groundColor = uniform(new THREE.Color('#6f8f4a'));
  const groundMaterial = new THREE.MeshStandardNodeMaterial({ roughness: 1 });
  const r = positionLocal.xz.length();
  const patch = positionLocal.x.mul(0.37).sin().mul(positionLocal.z.mul(0.29).cos()).mul(0.07);
  groundMaterial.colorNode = groundColor.mul(mix(float(0.85), float(1), r.div(20).clamp(0, 1)).add(patch));
  const ground = new THREE.Mesh(new THREE.CircleGeometry(300, 128).rotateX(-Math.PI / 2), groundMaterial);
  ground.userData.ground = true;
  scene.add(ground);

  // Every Species: Trees round the outside, Shrubs and Climbers (each on its own Demo Host) inside.
  const treeIds = speciesNames('tree');
  const innerIds: SpeciesName[] = [];
  const shrubs = speciesNames('shrub');
  const climbers = speciesNames('climber');
  // Alternate Shrubs and Climbers along the front row.
  for (let i = 0; i < Math.max(shrubs.length, climbers.length) * 2; i++) {
    const next = i % 4 === 1 ? shrubs[Math.floor(i / 4)] : climbers[i - Math.floor((i + 2) / 4)];
    if (next) innerIds.push(next);
  }
  for (const id of [...shrubs, ...climbers]) if (!innerIds.includes(id)) innerIds.push(id);
  const spots = layout(treeIds.length, innerIds.length);
  const season0 = seasonAt(0);
  const plants: Plant[] = [];
  /** Each plant with the spot it grows from (its place in the growth order). */
  const growing: { plant: Plant; spot: Spot }[] = [];

  // The trees are placed once they are measured (tallest at the back).
  const trees = await Promise.all(
    treeIds.map(async (id, i) => {
      const tree = createPlant(style.apply(await loadSpecies(id)), { seed: 3 + i, season: season0 });
      scene.add(tree);
      plants.push(tree);
      return tree;
    }),
  );
  for (const [i, id] of innerIds.entries()) {
    const species = await loadSpecies(id);
    const spot = spots.inner[i]!;
    const kind = CLIMBER_HOSTS[id];
    if (kind) {
      const group = new THREE.Group();
      const host = demoHost(kind);
      group.add(host);
      scene.add(group);
      group.updateMatrixWorld(true);
      const climber = createPlant(style.apply(species), { seed: 4 + i, season: season0, host: { objects: [host], points: attachmentPointsFrom(host) } });
      group.add(climber);
      group.position.set(spot.x, 0, spot.z);
      group.rotation.y = spot.facing;
      plants.push(climber);
      growing.push({ plant: climber, spot });
    } else {
      const shrub = createPlant(style.apply(species), { seed: 2 + i, season: season0 });
      shrub.position.set(spot.x, 0, spot.z);
      shrub.scale.setScalar(1.3);
      scene.add(shrub);
      plants.push(shrub);
      growing.push({ plant: shrub, spot });
    }
  }
  await Promise.all(plants.map((plant) => plant.ready));
  const measured = trees.map((tree) => ({ tree, height: framingBox(tree).getSize(new THREE.Vector3()).y }));
  measured.sort((a, b) => b.height - a.height);
  for (const [i, { tree, height }] of measured.entries()) {
    const spot = spots.trees[i]!;
    tree.scale.setScalar(shownHeight(height) / height);
    tree.position.set(spot.x, 0, spot.z);
    tree.rotation.y = spot.facing;
    growing.push({ plant: tree, spot });
  }
  // A low afternoon sun from behind the camera's right shoulder.
  const { pipeline } = realisticLook(renderer, scene, camera, { style: styleName, shadowExtent: 32 });
  sceneWind.set({ direction: [1, 0, -0.35], strength: 0.45 });

  const summer = new THREE.Color('#6f8f4a');
  const autumn = new THREE.Color('#8a8248');
  const winter = new THREE.Color('#7d8670');
  // The camera stands still.
  const pose = cameraAt();
  camera.position.set(...pose.position);
  camera.lookAt(new THREE.Vector3(...pose.target));

  /** Sets every uniform and transform for time t (seconds in the loop). */
  function setUp(t: number): void {
    const season = seasonAt(t);
    for (const plant of plants) plant.season = season;
    for (const { plant, spot } of growing) {
      const growth = growthAt(t, spot.order);
      plant.visible = growth > 0;
      plant.growth = growth;
    }
    sceneWind.time = windTimeAt(t);
    // The ground follows the year: green through spring and summer, browner in autumn, greyer in winter.
    const autumnness = Math.max(0, 1 - Math.abs(season - 0.72) / 0.14);
    const winterness = Math.max(0, 1 - Math.min(Math.abs(season - 0.95), Math.abs(season + 0.05)) / 0.15);
    groundColor.value.copy(summer).lerp(autumn, autumnness).lerp(winter, winterness);
  }

  // Compile every pipeline pass and material before the first real frame.
  for (const t of [4, 8, 12, 16]) {
    setUp(t);
    pipeline.render();
    await new Promise(requestAnimationFrame);
  }

  window.readmeHero = {
    status: 'ready',
    frames: FRAMES,
    fps: FPS,
    async show(i) {
      setUp(i / FPS);
      pipeline.render();
      await new Promise(requestAnimationFrame);
    },
  };

  if (params.has('t')) {
    setUp(Number(params.get('t')));
    pipeline.render();
  } else if (params.get('live') === '1') {
    const start = performance.now();
    renderer.setAnimationLoop(() => {
      setUp(((performance.now() - start) / 1000) % DURATION);
      pipeline.render();
    });
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  window.readmeHero = { status: 'error', error: message };
  console.error(error);
});
