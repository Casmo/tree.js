// Time of Day for the Viewer: how the hour lights the scene. Pure (plain numbers and sRGB hex colours,
// no three.js), so the Tree Site owns it and the library stays unchanged. The sun rises at 06:00 in
// the east, stands highest at 12:00 and sets at 18:00 in the west; at night a dim, cool moon opposite
// the sun is the key light, so the dark scene lets Enchanted's Inner Glow shine.

export type Vec3 = [number, number, number];

export interface TimeOfDayLook {
  /** Unit vector towards the sun (y < 0: below the horizon). */
  sunDirection: Vec3;
  /** The scene's one direct light: the sun by day, the moon at night. */
  light: { direction: Vec3; color: string; intensity: number };
  /** The hemisphere light: sky colour from above, ground colour from below. */
  sky: { color: string; ground: string; intensity: number };
  /** The scene background. */
  background: string;
}

/** The sun's height at midday, in degrees above the horizon (the Viewer's fixed look before Time of Day). */
const MIDDAY_ELEVATION = 54;
/** Where the midday sun stands, seen from above (x, z): to the front right of the first camera. */
const MIDDAY_HEADING = Math.atan2(3, 5);

/** Keyframes by the sun's height (the sine of its elevation); clamped outside, linear between. */
const SKY_KEYS: { at: number; color: string; ground: string; intensity: number; background: string }[] = [
  { at: -0.25, color: '#1b2744', ground: '#0a0d12', intensity: 0.3, background: '#0a1222' },
  { at: 0, color: '#c9876b', ground: '#2f2622', intensity: 0.7, background: '#e39a74' },
  { at: 0.12, color: '#e2d6cc', ground: '#46503a', intensity: 1.1, background: '#d6c3b4' },
  { at: 0.35, color: '#dceaf5', ground: '#4a5a34', intensity: 1.4, background: '#bcd3e2' },
];
const SUN_COLORS: { at: number; color: string }[] = [
  { at: 0, color: '#ff7a3d' },
  { at: 0.15, color: '#ffc98f' },
  { at: 0.35, color: '#fff6e8' },
];
const SUN_INTENSITY = 2.6;
const MOON = { color: '#9db2ff', intensity: 0.3 };

/** How the scene looks at `hours` (0..24, 12 = midday). */
export function timeOfDay(hours: number): TimeOfDayLook {
  const turn = (hours / 24) * Math.PI * 2;
  // -cos: lowest at midnight, rising steadily to its highest at midday, then falling again.
  const elevation = ((MIDDAY_ELEVATION * Math.PI) / 180) * -Math.cos(turn);
  // The heading swings half a turn from sunrise to sunset (east, front, west), the other half by night.
  const heading = MIDDAY_HEADING + turn - Math.PI;
  const flat = Math.cos(elevation);
  const sunDirection: Vec3 = [flat * Math.cos(heading), Math.sin(elevation), flat * Math.sin(heading)];
  const height = sunDirection[1];

  const sunIntensity = SUN_INTENSITY * smoothstep(-0.02, 0.35, height);
  const moonIntensity = MOON.intensity * smoothstep(0, -0.15, height);
  const light =
    sunIntensity >= moonIntensity
      ? { direction: sunDirection, color: mixKeys(SUN_COLORS, height, (key) => key.color), intensity: round(sunIntensity) }
      : { direction: sunDirection.map((value) => -value) as Vec3, color: MOON.color, intensity: round(moonIntensity) };

  const { lower, upper, t } = span(SKY_KEYS, height);
  return {
    sunDirection,
    light,
    sky: {
      color: mixHex(lower.color, upper.color, t),
      ground: mixHex(lower.ground, upper.ground, t),
      intensity: round(lower.intensity + (upper.intensity - lower.intensity) * t),
    },
    background: mixHex(lower.background, upper.background, t),
  };
}

/** The hour as a 24-hour clock for the slider: '06:30'. */
export function timeOfDayLabel(hours: number): string {
  const minutes = Math.round(hours * 60);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
}

const round = (value: number) => Math.round(value * 1000) / 1000;

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(Math.max((x - edge0) / (edge1 - edge0), 0), 1);
  return t * t * (3 - 2 * t);
}

/** The keyframes around `at` and how far between them (0..1). */
function span<K extends { at: number }>(keys: K[], at: number): { lower: K; upper: K; t: number } {
  if (at <= keys[0]!.at) return { lower: keys[0]!, upper: keys[0]!, t: 0 };
  for (let i = 1; i < keys.length; i++) {
    const upper = keys[i]!;
    if (at <= upper.at) {
      const lower = keys[i - 1]!;
      return { lower, upper, t: (at - lower.at) / (upper.at - lower.at) };
    }
  }
  const last = keys.at(-1)!;
  return { lower: last, upper: last, t: 0 };
}

function mixKeys<K extends { at: number }>(keys: K[], at: number, color: (key: K) => string): string {
  const { lower, upper, t } = span(keys, at);
  return mixHex(color(lower), color(upper), t);
}

/** Mixes two '#rrggbb' colours channel by channel (in sRGB: close enough for a sky). */
function mixHex(a: string, b: string, t: number): string {
  if (t === 0 || a === b) return a;
  const channel = (hex: string, shift: number) => (parseInt(hex.slice(1), 16) >> shift) & 255;
  const mixed = [16, 8, 0].map((shift) => Math.round(channel(a, shift) + (channel(b, shift) - channel(a, shift)) * t));
  return `#${mixed.map((value) => value.toString(16).padStart(2, '0')).join('')}`;
}
