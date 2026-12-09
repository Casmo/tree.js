// The Demo Hosts (ADR 0034, ADR 0037): the stand-in Hosts a Climber is shown on, since a Climber has no shape
// without one. Shared by the Tree Editor's Preview Host and the Tree Site's Viewer and cards. They stand around
// the Climber's Rooting Point (the origin): a short wall section in neutral stone whose front face is 10 cm
// behind it (a Clinger climbs it and spills over the top as Curtains, a Scrambler leans on it), or that wall
// with a Trellis in front: 2 x 1 cm slats on 30 cm centres, 5 cm off the wall, plus 3 mm wires (a Twiner's
// Supports). Both have Attachment Points along the Wall's top (`attach_top-1..5` empties on its front edge,
// read with `attachmentPointsFrom`), where Strands tie in before they spill over. The Tree Demo Host is a
// Catalogue Oak, grown by the app in its own Style.
import * as THREE from 'three/webgpu';
import type { AttachmentPoint } from '@casmo/tree.js';

export type DemoHostKind = 'wall' | 'trellis';

/** The Wall: 3 m wide, 1.8 m high, 30 cm thick. */
export const WALL_SIZE = { width: 3, height: 1.8, depth: 0.3 } as const;
/** How far the Wall's front face stands behind the Rooting Point, metres. */
export const WALL_OFFSET = 0.1;

const stone = new THREE.MeshStandardNodeMaterial({ color: '#b9ab98', roughness: 1 });
const timber = new THREE.MeshStandardNodeMaterial({ color: '#8a6a48', roughness: 0.9 });
const steel = new THREE.MeshStandardNodeMaterial({ color: '#6d7075', roughness: 0.5, metalness: 0.6 });

function part(name: string, geometry: THREE.BufferGeometry, material: THREE.Material, position: [number, number, number]): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  mesh.position.set(...position);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** Where the Attachment Points sit along the Wall's top front edge, metres from its middle. */
const TOP_POINTS = [-1.2, -0.6, 0, 0.6, 1.2];

/**
 * A Demo Host as one group of meshes around the Rooting Point (the origin). Give it to the Climber as
 * `host: { objects: [object], points: attachmentPointsFrom(object) }` once it is in the scene (or with its world
 * matrix updated).
 */
export function demoHost(kind: DemoHostKind): THREE.Group {
  const host = new THREE.Group();
  host.name = kind === 'wall' ? 'Wall' : 'Trellis';
  const { width, height, depth } = WALL_SIZE;
  host.add(part('wall', new THREE.BoxGeometry(width, height, depth), stone, [0, height / 2, -WALL_OFFSET - depth / 2]));
  TOP_POINTS.forEach((x, i) => {
    const point = new THREE.Object3D();
    point.name = `attach_top-${i + 1}`;
    point.position.set(x, height, -WALL_OFFSET);
    host.add(point);
  });
  if (kind === 'trellis') {
    // Slats 5 cm off the wall's face: uprights in front, rails behind them, wires just in front of the uprights.
    const z = -WALL_OFFSET + 0.05;
    for (let x = -1.2; x <= 1.21; x += 0.3) host.add(part('slat', new THREE.BoxGeometry(0.02, 1.7, 0.01), timber, [x, 0.85, z + 0.01]));
    for (let y = 0.3; y <= 1.71; y += 0.3) {
      host.add(part('rail', new THREE.BoxGeometry(2.6, 0.02, 0.01), timber, [0, y, z]));
      const wire = part('wire', new THREE.CylinderGeometry(0.0015, 0.0015, 2.6, 6), steel, [0, y + 0.15, z + 0.02]);
      wire.rotation.z = Math.PI / 2;
      host.add(wire);
    }
  }
  return host;
}

/**
 * A Demo Host's preset Attachment Points (ADR 0038), in the space around the Rooting Point: three on top of the
 * Wall's front edge, or three at the top of the Trellis. A fresh list each call.
 */
export function demoHostPoints(kind: DemoHostKind): (AttachmentPoint & { position: [number, number, number] })[] {
  const [y, z] = kind === 'wall' ? [WALL_SIZE.height, -WALL_OFFSET] : [1.7, -WALL_OFFSET + 0.06];
  return [
    { name: 'left', position: [-0.9, y, z] },
    { name: 'middle', position: [0, y, z] },
    { name: 'right', position: [0.9, y, z] },
  ];
}
