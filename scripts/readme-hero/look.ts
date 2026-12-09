// The README's realistic look, shared by the hero video (main.ts) and the readme-media stills: a blue sky
// gradient with a sun glow, a low warm sun casting soft shadows, a sky-tinted fill light and the Style's
// Scene Pipeline (AgX, AO, a little bloom, SMAA, clear distance fog and a thin ground mist; no god rays,
// which in the open lay a warm haze over the whole frame).
import * as THREE from 'three/webgpu';
import { dot, float, max, mix, positionWorldDirection, pow, uniform } from 'three/tsl';
import { SUGGESTED_PLANT_EFFECTS } from '@casmo/tree.js/effects';
import { createScenePipeline, SUGGESTED_SCENE_EFFECTS } from '@casmo/tree.js/scene';
import type { StyleName } from '../../src/styles/registry';

/**
 * The sky: a horizon-to-zenith gradient with a soft glow round the sun, as a background node (the
 * background is not fogged, so the sky stays blue while far plants fade into the horizon colour).
 */
export function createSky(sunDir: THREE.Vector3) {
  const horizon = new THREE.Color('#cfe0ef');
  const dir = positionWorldDirection;
  const gradient = mix(uniform(horizon), uniform(new THREE.Color('#2459b8')), pow(max(dir.y, float(0)), float(0.4)));
  const toward = max(dot(dir, uniform(sunDir)), float(0));
  const glow = pow(toward, float(10)).mul(0.35).add(pow(toward, float(300)).mul(1.2));
  return { node: gradient.add(uniform(new THREE.Color('#ffd9a8')).mul(glow)), horizon };
}

export interface LookOptions {
  style?: StyleName;
  /** Where the sun comes from (normalised in place). */
  sunDir?: THREE.Vector3;
  /** Half the width of the shadowed area round the origin, metres. */
  shadowExtent?: number;
  /** Distance fog start and end, metres. */
  fog?: [number, number];
  exposure?: number;
}

/**
 * Lights the scene (sky, sun, fill; replacing its lights), turns shadows on for every mesh in it now (`castShadows()` again for
 * meshes added later) and returns the Scene Pipeline to draw with: `pipeline.render()`.
 */
export function realisticLook(renderer: THREE.WebGPURenderer, scene: THREE.Scene, camera: THREE.Camera, options: LookOptions = {}) {
  const style = options.style ?? 'realistic';
  const extent = options.shadowExtent ?? 24;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const sunDir = (options.sunDir ?? new THREE.Vector3(0.55, 0.5, 0.65)).normalize();
  const sky = createSky(sunDir);
  scene.background = null;
  scene.backgroundNode = sky.node;
  for (const light of scene.children.filter((child) => child instanceof THREE.Light)) scene.remove(light);
  scene.add(new THREE.HemisphereLight('#dfeaff', '#5d6b3c', 1.1));
  const sun = new THREE.DirectionalLight('#fff0d8', 3.6);
  sun.position.copy(sunDir).multiplyScalar(extent * 2.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  Object.assign(sun.shadow.camera, { left: -extent, right: extent, top: extent, bottom: -extent, near: 1, far: extent * 6 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);

  const castShadows = () =>
    scene.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.receiveShadow = true;
      // The ground only receives (mark it with userData.ground).
      mesh.castShadow = !mesh.userData.ground;
    });
  castShadows();

  const suggested = SUGGESTED_SCENE_EFFECTS[style];
  const [near, far] = options.fog ?? [30, 260];
  const pipeline = createScenePipeline(renderer, scene, camera, { style, sun });
  pipeline.set({
    plantEffects: SUGGESTED_PLANT_EFFECTS[style],
    sceneEffects: {
      ...suggested,
      godrays: undefined,
      toneMapping: { ...suggested.toneMapping, exposure: options.exposure ?? 1.35 },
      fog: { near, far, color: sky.horizon, mist: { height: 1.5, strength: 0.18, near: 12, far: 60 } },
    },
  });
  return { sun, sky, pipeline, castShadows };
}
