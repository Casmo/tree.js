// What the Showcase draws, as plain data (no three.js, no DOM): which Species, where the trees stand,
// which Scene Effects and backdrop each Style gets, and the tier knobs that a lighter device turns
// down (showcaseTier picks one for the device; site/src/showcase.ts draws whatever tier it is given).
import { createRandom, type Habit, type StyleName } from '@casmo/tree.js';
import { SUGGESTED_SCENE_EFFECTS, type SceneEffectsSettings, type SceneFogOptions } from '@casmo/tree.js/scene';
import type { SpeciesName } from '@casmo/tree.js/species';
import { linkWithStyle } from './remembered-style';

/**
 * How much the Showcase draws. FULL_TIER is the desktop; lighter tiers (phones, weak GPUs) and
 * reduced motion are variations of it.
 */
export interface ShowcaseTier {
  /** A name for the test handle, e.g. 'full'. */
  name: string;
  /** Trees in the forest. */
  trees: number;
  /** Shrubs in the Shrub Forest between the trees. */
  shrubs: number;
  /** Ground-contact ambient occlusion (GTAO). */
  ao: boolean;
  /** God rays (they also need the sun's shadows, which are on only with god rays). */
  godrays: boolean;
  /** Detail Levels / Impostors for the far trees (WebGPU only; the WebGL2 fallback draws every tree in full). */
  detailLevels: boolean;
  /** Highest device pixel ratio the canvas renders at. */
  maxPixelRatio: number;
  /** Cycle through the Styles until the first interaction. */
  autoCycle: boolean;
  /** Slow camera drift (auto-rotate) until the visitor orbits. */
  drift: boolean;
}

/** The desktop Showcase: a big mixed grove with the whole Scene Pipeline. */
export const FULL_TIER: ShowcaseTier = {
  name: 'full',
  trees: 48,
  shrubs: 24,
  ao: true,
  godrays: true,
  detailLevels: true,
  maxPixelRatio: 1.5,
  autoCycle: true,
  drift: true,
};

/** Phones and weak devices: a smaller grove (still with Detail Levels), no AO or god rays, a lower pixel ratio. */
export const LIGHT_TIER: ShowcaseTier = {
  name: 'light',
  trees: 18,
  shrubs: 10,
  ao: false,
  godrays: false,
  detailLevels: true,
  maxPixelRatio: 1.25,
  autoCycle: true,
  drift: true,
};

/** What the page knows about the visitor's device and preferences. */
export interface ShowcaseDevice {
  /** Viewport size, CSS pixels. */
  width: number;
  height: number;
  /** navigator.hardwareConcurrency, when known. */
  cores?: number;
  /** navigator.deviceMemory (GB, Chromium only), when known. */
  memory?: number;
  /** The visitor asked to save data (navigator.connection.saveData). */
  saveData?: boolean;
  /** prefers-reduced-motion: reduce. */
  reducedMotion: boolean;
}

/** A viewport this narrow (or this low: a phone held sideways) is a phone. */
const SMALL_WIDTH = 760;
const SMALL_HEIGHT = 480;

/**
 * The tier for a device: the light tier on a small screen, a weak device (two cores or fewer, under
 * 4 GB) or with Save-Data, else the full one; reduced motion turns auto-cycling and drift off in either.
 */
export function showcaseTier(device: ShowcaseDevice): ShowcaseTier {
  const small = device.width <= SMALL_WIDTH || device.height <= SMALL_HEIGHT;
  const weak = (device.cores !== undefined && device.cores <= 2) || (device.memory !== undefined && device.memory < 4) || device.saveData === true;
  const tier = small || weak ? LIGHT_TIER : FULL_TIER;
  return device.reducedMotion ? { ...tier, autoCycle: false, drift: false } : tier;
}

/** The Species the Showcase mixes (ids): broadleaf and conifer, blossom and Fruit. */
export const SHOWCASE_SPECIES: readonly SpeciesName[] = ['oak', 'birch', 'maple', 'cherry', 'apple', 'douglas-fir', 'spruce', 'pine'];

/** The Shrub Species of the Shrub Forest beside the trees (Forests do not mix Habits, ADR 0032). */
export const SHOWCASE_SHRUBS: readonly SpeciesName[] = ['hydrangea', 'rugosa-rose'];

/**
 * The tree Species whose Variants are dressed with a Climber (ADR 0034), and the Climber Species each wears.
 * Half of such a Species' Variants carry it, so the same Species stands dressed and bare.
 */
export const SHOWCASE_DRESSING: Readonly<Partial<Record<SpeciesName, SpeciesName>>> = {
  oak: 'common-ivy',
  birch: 'boston-ivy',
  spruce: 'virginia-creeper',
  apple: 'climbing-rose',
};

/** The share of a dressed Species' Variants that carry its Climber. */
export const SHOWCASE_DRESSED_SHARE = 0.5;

/** The Growth and Season the Showcase starts at: fully grown in late summer, with full crowns and ripe Fruit. */
export const SHOWCASE_START = { growth: 1, season: 0.4 } as const;

/** The forest seed (every tree's look comes from it and the tree's id). */
export const SHOWCASE_SEED = 7;

/** A tree's spot, in tree heights (multiply by the Style's typical tree height for metres). */
export interface ShowcaseSpot {
  id: string;
  species: SpeciesName;
  x: number;
  z: number;
  /** Radians about the vertical axis. */
  rotation: number;
  scale: number;
}

/** Distance between neighbouring trees, in tree heights: crowns touch but stay readable. */
const SPACING = 0.55;
const JITTER = 0.08;
/** A Shrub's jitter about the middle of its gap, in tree heights. */
const SHRUB_JITTER = 0.03;

/**
 * The grove: `trees` spots on a jittered hexagonal grid around the origin (nearest first), the
 * Showcase Species dealt out evenly and shuffled. Always the same for the same number of trees.
 */
export function showcaseLayout({ trees, species = SHOWCASE_SPECIES, seed = SHOWCASE_SEED }: { trees: number; species?: readonly SpeciesName[]; seed?: number }): ShowcaseSpot[] {
  const random = createRandom(seed);
  const rows = Math.ceil(Math.sqrt(trees)) + 2;
  const grid: { x: number; z: number }[] = [];
  for (let row = -rows; row <= rows; row++) {
    for (let col = -rows; col <= rows; col++) {
      grid.push({ x: (col + (row & 1 ? 0.5 : 0)) * SPACING, z: row * SPACING * (Math.sqrt(3) / 2) });
    }
  }
  const spots = grid.sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z) || a.x - b.x || a.z - b.z).slice(0, trees);
  const dealt = spots.map((_, i) => species[i % species.length]!);
  for (let i = dealt.length - 1; i > 0; i--) {
    const j = random.int(0, i);
    [dealt[i], dealt[j]] = [dealt[j]!, dealt[i]!];
  }
  return spots.map((spot, i) => ({
    id: `t${i}`,
    species: dealt[i]!,
    x: spot.x + random.range(-JITTER, JITTER),
    z: spot.z + random.range(-JITTER, JITTER),
    rotation: random.range(0, Math.PI * 2),
    scale: random.range(0.85, 1.15),
  }));
}

/** How far the Shrub belt reaches in and out of the grove's edge, in tree heights. */
const SHRUB_BELT = 0.3;
/** A Shrub keeps this far from every trunk, in tree heights. */
const SHRUB_CLEARANCE = 0.2;

/**
 * The Shrub Forest: `shrubs` spots in a belt along the edge of a `trees` grove, as at a wood's edge, where the
 * camera sees them past the crowns. Each stands in a gap of the trees' grid (the middle of one of its
 * triangles), clear of every trunk; they are spread evenly round the grove and the Shrub Species dealt out in
 * turn. Ids `s<i>` (the trees are `t<i>`). Always the same for the same numbers.
 */
export function showcaseShrubLayout({ shrubs, trees, species = SHOWCASE_SHRUBS, seed = SHOWCASE_SEED }: { shrubs: number; trees: number; species?: readonly SpeciesName[]; seed?: number }): ShowcaseSpot[] {
  const random = createRandom(seed + 1);
  const grove = showcaseLayout({ trees, seed });
  const radius = Math.max(0, ...grove.map((spot) => Math.hypot(spot.x, spot.z)));
  const rows = Math.ceil(Math.sqrt(trees)) + 3;
  const rise = SPACING * (Math.sqrt(3) / 2);
  const gaps: { x: number; z: number; angle: number }[] = [];
  for (let row = -rows; row <= rows; row++) {
    for (let col = -rows; col <= rows; col++) {
      const x = (col + (row & 1 ? 0.5 : 0)) * SPACING;
      const z = row * rise;
      // The two triangles above this grid point: their middles are a third of a row up and two thirds up.
      for (const gap of [
        { x: x + SPACING / 2, z: z + rise / 3 },
        { x, z: z + (rise * 2) / 3 },
      ]) {
        const out = Math.hypot(gap.x, gap.z) - radius;
        if (Math.abs(out) > SHRUB_BELT) continue;
        if (grove.some((tree) => Math.hypot(tree.x - gap.x, tree.z - gap.z) < SHRUB_CLEARANCE + SHRUB_JITTER * 2)) continue;
        gaps.push({ ...gap, angle: Math.atan2(gap.z, gap.x) });
      }
    }
  }
  // Evenly round the grove: every k-th gap by angle.
  gaps.sort((a, b) => a.angle - b.angle);
  const step = gaps.length / Math.max(1, shrubs);
  const offset = random.range(0, step);
  const picked = Array.from({ length: Math.min(shrubs, gaps.length) }, (_, i) => gaps[Math.floor(offset + i * step) % gaps.length]!);
  return picked.map((gap, i) => ({
    id: `s${i}`,
    species: species[i % species.length]!,
    x: gap.x + random.range(-SHRUB_JITTER, SHRUB_JITTER),
    z: gap.z + random.range(-SHRUB_JITTER, SHRUB_JITTER),
    rotation: random.range(0, Math.PI * 2),
    scale: random.range(0.9, 1.3),
  }));
}

/**
 * The Species a click on a plant at `spot` opens, from the Habit drawn at the clicked pixel: a riding Climber
 * opens its own Species Page (ADR 0034), the trunk and crown the Host Tree's; a Shrub its own.
 */
export function showcaseOpens(spot: ShowcaseSpot, habit: Habit): SpeciesName {
  return (habit === 'climber' && SHOWCASE_DRESSING[spot.species]) || spot.species;
}

/**
 * The suggested fog distances are tuned for a scene with its front tree 10-15 m away; the Showcase's
 * front trees stand about 3.5 tree heights from the camera, so the fog is scaled by a quarter of the
 * tree height: it starts just past the front trees and veils the back of the grove.
 */
const FOG_SCALE = 1 / 4;
/** Realistic's god rays, for every Style (only Realistic suggests them). */
const GODRAYS = SUGGESTED_SCENE_EFFECTS.realistic.godrays!;
/** A faint bloom for the Styles that suggest none. */
const FAINT_BLOOM = { strength: 0.04, radius: 0.4, threshold: 0.85 };

const scaled = (value: number | undefined, k: number) => (value === undefined ? undefined : value * k);

function scaleFog(fog: SceneFogOptions, k: number): SceneFogOptions {
  const { mist } = fog;
  return {
    ...fog,
    near: scaled(fog.near, k),
    far: scaled(fog.far, k),
    ...(mist && {
      mist: {
        ...mist,
        height: scaled(mist.height, k),
        near: scaled(mist.near, k),
        far: scaled(mist.far, k),
        ...(mist.farLayer && { farLayer: { ...mist.farLayer, near: scaled(mist.farLayer.near, k), far: scaled(mist.farLayer.far, k) } }),
      },
    }),
  };
}

/**
 * The Showcase's Scene Effects for a Style: its suggestion (tone mapping, fog, AO, bloom, SMAA) with god
 * rays and at least a faint bloom, a coloured fog in the sky's colour, the fog scaled to trees `treeHeight` metres tall (and so to the camera distance), minus what the tier
 * switches off.
 */
export function showcaseSceneEffects(style: StyleName, tier: ShowcaseTier, treeHeight: number): SceneEffectsSettings {
  const suggested = SUGGESTED_SCENE_EFFECTS[style];
  const effects: SceneEffectsSettings = { ...suggested, bloom: suggested.bloom ?? FAINT_BLOOM, godrays: GODRAYS };
  // A coloured fog takes the sky's colour, so the far ground melts into the sky without a horizon line.
  if (suggested.fog) effects.fog = scaleFog({ ...suggested.fog, ...(suggested.fog.color !== undefined && { color: showcaseBackdrop(style).sky }) }, treeHeight * FOG_SCALE);
  if (!tier.ao) delete effects.ao;
  if (!tier.godrays) delete effects.godrays;
  return effects;
}

/** Sky, ground and light of the Showcase scene for a Style. */
export interface ShowcaseBackdrop {
  sky: string;
  ground: string;
  /** Hemisphere (sky) light intensity. */
  ambient: number;
  sun: number;
  sunColor: string;
}

const DAY: ShowcaseBackdrop = { sky: '#b9d2e6', ground: '#5f7f45', ambient: 1.6, sun: 3.2, sunColor: '#fff1d6' };

/** The backdrop: a soft day sky, warmer for the painted Styles, pastel for Whimsical and night for Enchanted (its Inner Glow shines in the dark). */
export function showcaseBackdrop(style: StyleName): ShowcaseBackdrop {
  switch (style) {
    case 'enchanted':
      return { sky: '#2e2152', ground: '#1d1a33', ambient: 0.35, sun: 0.6, sunColor: '#9aa6ff' };
    case 'whimsical':
      return { ...DAY, sky: '#f6e3f1', ground: '#9fd38a' };
    case 'painterly':
    case 'stylized-painterly':
      return { ...DAY, sky: '#d9e4dc', ground: '#7d9a55', sunColor: '#ffe8c2' };
    default:
      return DAY;
  }
}

/** The Species Page a tree in the Showcase opens, in the current Style (relative to the home page). */
export function showcaseTreeHref(species: SpeciesName, style: StyleName): string {
  return linkWithStyle(`plants/${species}/`, style);
}
