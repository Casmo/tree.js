// Pure timing and layout of the README hero video (scripts/readme-hero/main.ts): a 10 second loop at 60 fps.
// No three.js here, so it is unit tested (test/readme-hero.test.ts). Everything is periodic in DURATION, so
// frame FRAMES would be frame 0 again: the camera makes one whole turn, the Season one whole year and the
// Wind clock swings back and forth (the sway reverses smoothly instead of jumping at the seam).

/** Loop length in seconds (the README asks for at most 10). */
export const DURATION = 10;
/** Frames per second of the captured video. */
export const FPS = 60;
/** Frames in one loop. */
export const FRAMES = DURATION * FPS;

/** The Season at time t: one whole year per loop, starting in early spring (blossom). Always in [0, 1). */
export function seasonAt(t: number, start = 0.22): number {
  const s = (start + t / DURATION) % 1;
  return s < 0 ? s + 1 : s;
}

/** The Wind clock at time t: a slow swing round `base` (periodic, so the sway loops without a jump). */
export function windTimeAt(t: number, base = 4, swing = 1.4): number {
  return base + swing * Math.sin((2 * Math.PI * t) / DURATION);
}

/** Where the camera is and what it looks at, metres. */
export interface CameraPose {
  position: [number, number, number];
  target: [number, number, number];
}

/**
 * The camera at time t: behind the middle of the ring, looking out across it at the plants, turning once
 * per loop (clockwise seen from above) and bobbing gently up and down twice per loop.
 */
export function cameraAt(t: number, ring = RING): CameraPose {
  const angle = (2 * Math.PI * t) / DURATION;
  const dx = Math.cos(angle);
  const dz = Math.sin(angle);
  const back = ring.camera.back;
  const height = ring.camera.height + 0.25 * Math.sin((4 * Math.PI * t) / DURATION);
  return {
    position: [-dx * back, height, -dz * back],
    target: [dx * ring.camera.lookAt, ring.camera.targetHeight, dz * ring.camera.lookAt],
  };
}

/** The ring the plants stand on: trees on the outside, Shrubs and Climbers (on walls) inside. */
export const RING = {
  trees: { radius: 19, rows: 2, rowGap: 3.5 },
  inner: { radius: 10.5 },
  camera: { back: 6, height: 3.4, lookAt: 16, targetHeight: 4.6 },
} as const;

/** A spot on the ground: x, z (metres) and the turn about y (radians) that faces the middle. */
export interface Spot {
  x: number;
  z: number;
  /** Turn so that local +z points to the middle of the ring. */
  facing: number;
}

const spotAt = (angle: number, radius: number): Spot => {
  const x = Math.cos(angle) * radius;
  const z = Math.sin(angle) * radius;
  // Local +z (0, 0, 1) turned by `facing` about y is (sin f, 0, cos f): point it at -(x, z).
  return { x, z, facing: Math.atan2(-x, -z) };
};

/**
 * Spots for `trees` trees round the outer ring, alternately on the front and the back row (so neighbours
 * overlap less), and for `inner` Shrubs and Climbers on the inner ring, between the trees.
 */
export function layout(trees: number, inner: number, ring = RING): { trees: Spot[]; inner: Spot[] } {
  const treeSpots = Array.from({ length: trees }, (_, i) => {
    const radius = ring.trees.radius + (i % ring.trees.rows) * ring.trees.rowGap;
    return spotAt((2 * Math.PI * i) / trees, radius);
  });
  const innerSpots = Array.from({ length: inner }, (_, i) => spotAt((2 * Math.PI * (i + 0.5)) / inner, ring.inner.radius));
  return { trees: treeSpots, inner: innerSpots };
}

/**
 * The height (m) a tree is shown at: species range from a 4 m almond to a 90 m redwood, so the heights are
 * squeezed into [min, max] (keeping their order) to fit one frame.
 */
export function shownHeight(natural: number, min = 6, max = 13, naturalMin = 4, naturalMax = 60): number {
  const k = Math.min(Math.max((Math.log(natural) - Math.log(naturalMin)) / (Math.log(naturalMax) - Math.log(naturalMin)), 0), 1);
  return min + (max - min) * k;
}
