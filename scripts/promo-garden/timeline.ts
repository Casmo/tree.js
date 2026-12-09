// Pure timing helpers of the garden promo video (scripts/promo-garden/main.ts): a looping spline for the
// moving camera, the camera path itself and the end card's fade. No three.js here, so they are unit tested
// (test/promo-garden-timeline.test.ts). Easing, keyframe tracks and envelopes come from the first promo video.
import { clamp01, smoothstep } from '../promo-video/timeline';

/** Loop length in seconds: the video is made to play on repeat. */
export const DURATION = 60;
/** Frames per second of the captured video. */
export const FPS = 60;
/** Frames in one loop (the frame at DURATION is frame 0 again). */
export const FRAMES = DURATION * FPS;

/** A key of a looping spline: the value at time `t` (seconds, 0 <= t < duration). */
export interface SplineKey {
  t: number;
  value: number;
}

/**
 * A smooth (C1) periodic spline through keys: cubic Hermite with Catmull-Rom tangents over the
 * (unevenly spaced) key times, wrapping round the loop. The value at `t + duration` is the value at `t`
 * plus `wrap`, so an angle can make whole turns per loop (`wrap` = 2π · turns) and still move on at the seam
 * with the same speed. Unlike an eased keyframe track it never stops at a key: a camera on it glides.
 */
export function loopSpline(keys: readonly SplineKey[], duration: number, wrap = 0): (t: number) => number {
  if (keys.length < 2) throw new Error('A looping spline needs at least two keys');
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i]!;
    if (key.t < 0 || key.t >= duration) throw new Error(`Key time ${key.t} is outside [0, ${duration})`);
    if (i > 0 && key.t <= keys[i - 1]!.t) throw new Error('Key times must increase');
  }
  const n = keys.length;
  // The key i + k·n is key i shifted by k loops (time + k·duration, value + k·wrap).
  const at = (i: number): { t: number; value: number } => {
    const k = Math.floor(i / n);
    const key = keys[i - k * n]!;
    return { t: key.t + k * duration, value: key.value + k * wrap };
  };
  const tangent = (i: number): number => {
    const a = at(i - 1);
    const b = at(i + 1);
    return (b.value - a.value) / (b.t - a.t);
  };
  return (time: number) => {
    const turns = Math.floor((time - keys[0]!.t) / duration);
    const local = time - turns * duration;
    let i = 0;
    while (i < n && at(i + 1).t <= local) i++;
    const a = at(i);
    const b = at(i + 1);
    const h = b.t - a.t;
    const s = (local - a.t) / h;
    const s2 = s * s;
    const s3 = s2 * s;
    const value =
      (2 * s3 - 3 * s2 + 1) * a.value + (s3 - 2 * s2 + s) * h * tangent(i) + (-2 * s3 + 3 * s2) * b.value + (s3 - s2) * h * tangent(i + 1);
    return value + turns * wrap;
  };
}

/** One camera key: orbit angle round the garden centre (radians, growing), distance, height and where it looks. */
export interface CameraKey {
  t: number;
  /** Orbit angle (radians) of the camera round the y axis; 0 is +z. */
  angle: number;
  /** Horizontal distance from the centre of the garden (m). */
  radius: number;
  /** Camera height above the ground (m). */
  height: number;
  /** The point looked at (m). */
  target: [number, number, number];
}

/** Whole turns the camera makes per loop. */
export const CAMERA_TURNS = 2;

/**
 * The camera path, one key per beat of the script (main.ts). Its angle grows by CAMERA_TURNS full turns
 * per loop, so the path is seamless; it slows down in the snow (the breather) and speeds up through the
 * Style rapid fire into the Enchanted climax.
 */
export const CAMERA_KEYS: CameraKey[] = [
  // Hook: low on the ground, looking at the spot where the hero tree sprouts.
  { t: 0, angle: 0, radius: 10.5, height: 1.1, target: [0, 1.8, 0] },
  // It shoots up: the camera rises with it.
  { t: 4.5, angle: 0.55, radius: 10.5, height: 2.2, target: [0, 3.6, 0] },
  // The garden fills in: past the ruin, where the Boston ivy climbs.
  { t: 9.5, angle: 1.5, radius: 12.5, height: 2.6, target: [-2.5, 2.8, -1.5] },
  // High summer reveal: back and up.
  { t: 14.5, angle: 2.55, radius: 15, height: 5, target: [0, 3.4, 0] },
  // Autumn storm: low and close, leaves and rain flying past.
  { t: 20, angle: 3.6, radius: 11.5, height: 1.7, target: [1, 3.2, 0] },
  // Snow: slow and wide (the breather).
  { t: 25.5, angle: 4.25, radius: 15.5, height: 4.2, target: [0, 3, 0] },
  // Style rapid fire: speeding up.
  { t: 30, angle: 4.85, radius: 14, height: 3, target: [0, 3.2, 0] },
  { t: 34.5, angle: 5.95, radius: 12.5, height: 2.2, target: [0, 3.4, 0] },
  { t: 39, angle: 7.15, radius: 12, height: 2.6, target: [0, 3.3, 0] },
  // Night falls: low under the glowing crown.
  { t: 44, angle: 8.35, radius: 11, height: 1.3, target: [0, 3.6, 0] },
  // Climax: a crane up over the whole glowing garden.
  { t: 49.5, angle: 9.9, radius: 17, height: 8.5, target: [0, 2, 0] },
  // Dawn: settle in for the end card, then back down to the opening shot.
  { t: 54, angle: 11, radius: 14, height: 3.4, target: [0, 3.4, 0] },
];

const tracks = {
  angle: loopSpline(CAMERA_KEYS.map((key) => ({ t: key.t, value: key.angle })), DURATION, CAMERA_TURNS * 2 * Math.PI),
  radius: loopSpline(CAMERA_KEYS.map((key) => ({ t: key.t, value: key.radius })), DURATION),
  height: loopSpline(CAMERA_KEYS.map((key) => ({ t: key.t, value: key.height })), DURATION),
  target: [0, 1, 2].map((c) => loopSpline(CAMERA_KEYS.map((key) => ({ t: key.t, value: key.target[c]! })), DURATION)),
};

/**
 * The camera at time t: its position and look-at target (m). `widen` (>= 1) pulls it back for a narrow frame
 * (square, portrait), so the garden still fits.
 */
export function cameraAt(t: number, widen = 1): { position: [number, number, number]; target: [number, number, number] } {
  const angle = tracks.angle(t);
  const radius = tracks.radius(t) * widen;
  const height = tracks.height(t) + (widen - 1) * 1.5;
  const target = tracks.target.map((track) => track(t)) as [number, number, number];
  return { position: [Math.sin(angle) * radius, height, Math.cos(angle) * radius], target };
}

/** Vertical field of view (degrees) of the landscape (16:9) video. */
export const FOV = 38;

/**
 * Field of view (vertical, degrees) and pull-back factor for a viewport aspect ratio (width / height): the
 * landscape lens for 16:9 and wider; a wider lens (up to about 62°) for a portrait frame, so it still shows
 * a garden's width rather than a sliver, and a camera pulled back a little for square and portrait frames.
 */
export function framing(aspect: number): { fov: number; widen: number } {
  const base = Math.tan((FOV * Math.PI) / 360);
  const tanHalf = Math.max(base, 0.34 / aspect);
  const fov = (360 / Math.PI) * Math.atan(tanHalf);
  const narrow = clamp01((16 / 9 - aspect) / (16 / 9 - 1));
  return { fov, widen: 1 + 0.2 * narrow };
}

/** Opacity of the end card (the package name) at time t: in at 52.5 s, out by 58.4 s, never at the seam. */
export const endCard = (t: number): number => smoothstep(52.5, 53.6, t) * (1 - smoothstep(57.4, 58.4, t));
