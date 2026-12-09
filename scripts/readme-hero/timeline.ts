// Pure timing and layout of the README hero video (scripts/readme-hero/main.ts): a slow 20 second loop at
// 60 fps. No three.js here, so it is unit tested (test/readme-hero.test.ts).
// The camera stands still (no turning: a still, eye-level view of a garden bed). In each loop the garden
// grows from nothing in early spring, goes through one whole year and is taken back at the end of winter,
// so frame FRAMES is frame 0 again: Growth is 0 at both ends, the Season wraps from late winter to late
// winter and the Wind clock swings back and forth (the sway reverses smoothly instead of jumping at the seam).

/** Loop length in seconds. */
export const DURATION = 20;
/** Frames per second of the captured video. */
export const FPS = 60;
/** Frames in one loop. */
export const FRAMES = DURATION * FPS;

/** The Season at time t: one whole year per loop, starting at the end of winter. Always in [0, 1). */
export function seasonAt(t: number, start = 0.1): number {
  const s = (start + t / DURATION) % 1;
  return s < 0 ? s + 1 : s;
}

/** The Wind clock at time t: a slow swing round `base` (periodic, so the sway loops without a jump). */
export function windTimeAt(t: number, base = 4, swing = 1.4): number {
  return base + swing * Math.sin((2 * Math.PI * t) / DURATION);
}

/** When the garden grows in and is taken back, seconds in the loop. */
export const GROWTH = {
  /** The first plant starts to grow. */
  start: 0.3,
  /** Seconds one plant takes to grow up. */
  grow: 4.8,
  /** The last plant starts this much later than the first (back rows first, front last). */
  stagger: 1.2,
  /** The first plant starts to shrink back. */
  shrink: 16.4,
  /** Seconds one plant takes to shrink back. */
  shrinkTime: 1.9,
} as const;

const smooth = (x: number): number => {
  const k = Math.min(Math.max(x, 0), 1);
  return k * k * (3 - 2 * k);
};

/**
 * The Growth of a plant at time t: 0 at the start, up to 1 through spring and summer, held, and back to 0
 * at the end of winter. `order` in [0, 1] staggers the plants (0 grows first and shrinks first).
 */
export function growthAt(t: number, order = 0, g = GROWTH): number {
  const delay = order * g.stagger;
  const up = smooth((t - g.start - delay) / g.grow);
  const down = smooth((t - g.shrink - delay) / g.shrinkTime);
  return up * (1 - down);
}

/** Where the camera is and what it looks at, metres. */
export interface CameraPose {
  position: [number, number, number];
  target: [number, number, number];
}

/** The garden bed: rows of trees (tallest at the back), a front row of Shrubs and Climbers, and the camera. */
export const BED = {
  /** z of each tree row, back to front, metres. */
  treeRows: [-14, -8, -2],
  /** Spacing between trees within a row, metres. */
  treeGap: 4.4,
  /** z of the Shrub and Climber row. */
  innerRow: 5,
  innerGap: 3.8,
  camera: { position: [0, 3.2, 26] as [number, number, number], target: [0, 6, -6] as [number, number, number] },
} as const;

/** The camera: fixed, the same at every moment of the loop (so it takes no time). */
export function cameraAt(bed = BED): CameraPose {
  return { position: [...bed.camera.position], target: [...bed.camera.target] };
}

/** A spot on the ground: x, z (metres) and the turn about y (radians) that faces the camera. */
export interface Spot {
  x: number;
  z: number;
  /** Turn so that local +z points at the camera. */
  facing: number;
  /** Order in which it grows, 0 (first) .. 1 (last): back rows first, the front row last. */
  order: number;
}

const spotAt = (x: number, z: number, order: number, bed = BED): Spot => {
  const [cx, , cz] = bed.camera.position;
  // Local +z (0, 0, 1) turned by `facing` about y is (sin f, 0, cos f): point it at the camera.
  return { x, z, facing: Math.atan2(cx - x, cz - z), order };
};

/** Positions spread evenly round 0, `gap` apart, shifted by `shift` (to stagger rows). */
const row = (n: number, gap: number, shift = 0): number[] => Array.from({ length: n }, (_, i) => (i - (n - 1) / 2) * gap + shift);

/**
 * Spots for `trees` trees in rows (index 0 at the back; give the tallest first) and for `inner` Shrubs and
 * Climbers in front of them. Rows are staggered so the trees behind show between the ones in front.
 */
export function layout(trees: number, inner: number, bed = BED): { trees: Spot[]; inner: Spot[] } {
  const rows = bed.treeRows.length;
  const perRow = Math.ceil(trees / rows);
  const treeSpots: Spot[] = [];
  for (let r = 0; r < rows; r++) {
    const n = Math.min(perRow, trees - r * perRow);
    if (n <= 0) break;
    const shift = r % 2 === 1 ? bed.treeGap / 2 : 0;
    // A little seeded jitter in depth so the rows do not look planted with a ruler.
    for (const [i, x] of row(n, bed.treeGap, shift).entries()) {
      const jitter = Math.sin((r * 31 + i) * 12.9898) * 0.9;
      treeSpots.push(spotAt(x, bed.treeRows[r]! + jitter, (rows > 1 ? r / (rows - 1) : 0) * 0.75, bed));
    }
  }
  const innerSpots = row(inner, bed.innerGap).map((x) => spotAt(x, bed.innerRow, 1, bed));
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
