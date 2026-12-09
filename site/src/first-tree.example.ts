// The first-tree example on the Getting started page, shown verbatim from the first import on (by
// site/src/content-build.ts). It lives in a real module so `npm run typecheck` keeps it in step with
// the public API. Never imported by the site.
import * as THREE from 'three/webgpu';
import { createPlant } from '@casmo/tree.js';
import { oak } from '@casmo/tree.js/species';
import realistic from '@casmo/tree.js/styles/realistic';

const renderer = new THREE.WebGPURenderer({ antialias: true });
renderer.setSize(innerWidth, innerHeight);
document.body.appendChild(renderer.domElement);
await renderer.init();

const scene = new THREE.Scene();
scene.add(new THREE.HemisphereLight('#ffffff', '#6a7a4a', 1.5));
const sun = new THREE.DirectionalLight('#ffffff', 2.5);
sun.position.set(5, 8, 3);
scene.add(sun);

const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.1, 200);
camera.position.set(22, 9, 22);
camera.lookAt(0, 8, 0);

// An Oak in the Realistic Style: the same Seed always grows the same tree.
const tree = createPlant(realistic.apply(oak), { seed: 42 });
await tree.ready; // its bark and leaf textures have loaded
scene.add(tree);

renderer.setAnimationLoop(() => renderer.render(scene, camera));
