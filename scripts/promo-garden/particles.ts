// Weather and magic particles of the garden promo video: instanced meshes whose instances move as a pure
// function of time (so any frame can be drawn on its own), faded in and out one by one by an amount (0..1).
import * as THREE from 'three/webgpu';
import { createRandom } from '@casmo/tree.js';
import { smoothstep, type Key } from '../promo-video/timeline';

export type ParticleKind = 'pollen' | 'petals' | 'leaves' | 'rain' | 'snow' | 'confetti' | 'fireflies' | 'motes';

export interface ParticleSpec {
  kind: ParticleKind;
  /** How many are in the air over time (0..1). */
  keys: Key<number>[];
}

export interface Particles {
  keys: Key<number>[];
  update(t: number, amount: number): void;
}

const PALETTES: Record<ParticleKind, string[]> = {
  pollen: ['#fff3c4', '#ffe9a8'],
  petals: ['#f4b6d2', '#d9b8f2', '#ffffff', '#f8c9dc'],
  leaves: ['#d8762a', '#b8401f', '#e8a83a', '#9c2a1a'],
  rain: ['#c8d6e6'],
  snow: ['#ffffff'],
  confetti: ['#ff8fc7', '#7fe0c0', '#ffe066', '#c9a2ff', '#ffab5e'],
  fireflies: ['#59ffe4', '#ff5ce0', '#8aa8ff', '#c6ff6b'],
  motes: ['#ffd9a8', '#fff0d0'],
};

/** Particles that glow (HDR instance colours, so the bloom picks them up). */
const GLOW: Partial<Record<ParticleKind, number>> = { fireflies: 7, pollen: 2.2, motes: 2.5 };

/** Metres per second they fall at (0: they float). */
const FALL: Record<ParticleKind, number> = { pollen: 0, petals: 0.8, leaves: 1.3, rain: 16, snow: 1.0, confetti: 1.7, fireflies: 0, motes: 0 };

const COUNT: Record<ParticleKind, number> = { pollen: 260, petals: 420, leaves: 460, rain: 1400, snow: 1100, confetti: 520, fireflies: 160, motes: 240 };

export function createParticles(spec: ParticleSpec, group: THREE.Object3D, top: number): Particles {
  const { kind } = spec;
  const random = createRandom(kind.length * 977 + kind.charCodeAt(0) * 13);
  const count = COUNT[kind];
  let geometry: THREE.BufferGeometry;
  let material: THREE.Material;
  if (kind === 'rain') {
    geometry = new THREE.BoxGeometry(0.012, 0.55, 0.012);
    material = new THREE.MeshBasicNodeMaterial({ transparent: true, opacity: 0.4, depthWrite: false });
  } else if (kind === 'snow') {
    geometry = new THREE.IcosahedronGeometry(0.04, 0);
    material = new THREE.MeshBasicNodeMaterial();
  } else if (kind === 'fireflies' || kind === 'pollen' || kind === 'motes') {
    geometry = new THREE.IcosahedronGeometry(kind === 'fireflies' ? 0.035 : 0.018, 1);
    material = new THREE.MeshBasicNodeMaterial();
  } else {
    const w = kind === 'confetti' ? 0.12 : kind === 'leaves' ? 0.11 : 0.08;
    geometry = new THREE.PlaneGeometry(w, w * (kind === 'confetti' ? 0.5 : 0.7));
    material = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
  }
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  const palette = PALETTES[kind];
  const floating = FALL[kind] === 0;
  const seeds = Array.from({ length: count }, (_, i) => {
    const c = new THREE.Color(palette[i % palette.length]!);
    c.multiplyScalar(GLOW[kind] ?? 1);
    mesh.setColorAt(i, c);
    return {
      r: floating ? random.range(1, kind === 'fireflies' ? 14 : 9) : random.range(0.3, 18),
      a: random.range(0, Math.PI * 2),
      y: random.next(),
      speed: random.range(0.7, 1.3),
      phase: random.range(0, Math.PI * 2),
      spin: new THREE.Vector3(random.range(-1, 1), random.range(-1, 1), random.range(-1, 1)).normalize(),
      threshold: random.next(),
    };
  });
  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const fall = FALL[kind];
  group.add(mesh);
  return {
    keys: spec.keys,
    update(t, amount) {
      mesh.visible = amount > 0.001;
      if (!mesh.visible) return;
      seeds.forEach((s, i) => {
        // One by one (by threshold) as the amount rises, shrinking as they go.
        const on = smoothstep(s.threshold, s.threshold + 0.15, amount * 1.15);
        let x = Math.cos(s.a) * s.r;
        let z = Math.sin(s.a) * s.r;
        let y: number;
        if (floating) {
          const lift = kind === 'fireflies' ? 0.4 + s.y * 6.5 : 0.3 + s.y * 6;
          y = lift + 0.5 * Math.sin(t * 0.8 * s.speed + s.phase);
          const drift = kind === 'fireflies' ? 0.8 : 0.5;
          x += drift * Math.sin(t * 0.55 * s.speed + s.phase * 2);
          z += drift * Math.cos(t * 0.45 * s.speed + s.phase);
        } else {
          y = top - ((s.y * top + t * fall * s.speed) % top);
          const sway = kind === 'rain' ? 0 : kind === 'leaves' ? 0.9 : 0.6;
          // Blown sideways a little, as by the Wind (+x).
          x += sway * Math.sin(t * 1.3 * s.speed + s.phase) + (kind === 'rain' ? 0 : 0.6 * Math.sin(t * 0.4 + s.phase));
          z += sway * Math.cos(t * 1.1 * s.speed + s.phase);
        }
        position.set(x, y, z);
        if (kind === 'rain') quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), 0.12);
        else if (floating || kind === 'snow') quaternion.identity();
        else quaternion.setFromAxisAngle(s.spin, t * 3 * s.speed + s.phase);
        const pulse = kind === 'fireflies' ? 0.55 + 0.45 * Math.sin(t * 3 * s.speed + s.phase) : floating ? 0.7 + 0.3 * Math.sin(t * 2 * s.speed + s.phase) : 1;
        scale.setScalar(on * pulse + 1e-4);
        matrix.compose(position, quaternion, scale);
        mesh.setMatrixAt(i, matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}
