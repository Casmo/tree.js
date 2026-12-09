// The garden promo video: a 60 second loop at 60 fps (1920x1080, or the viewport's size and aspect ratio),
// captured frame by frame by scripts/promo-garden/capture.mjs (or played live in a browser).
// A small walled garden (temporary Polyfork props: a ruined nave wall, a pergola, a picket
// fence, a low wall, lanterns, a bench, a well, a birdbath, rocks, grass and ferns) is planted with a hero
// oak, seven Climbers on the props and on the oak (common ivy riding the tree, Boston ivy and Virginia creeper
// on either side of the ruin,
// Chinese wisteria and clematis twining the pergola, a climbing rose scrambling up the fence), Shrubs
// (hydrangea, rugosa rose) and a ring of backdrop Forest trees. The camera glides round it on a looping
// spline (two turns per loop). The interest curve:
//    0 -  5  hook: dawn mist, the hero oak shoots up from the ground (realistic)
//    5 - 16  build: the Climbers climb, the Shrubs fill in, spring to high summer, wisteria and roses bloom
//   16 - 24  first peak: autumn, the creepers turn crimson, Wind Bursts, falling leaves, a rain storm (Wetness)
//   24 - 29  breather: snow falls, Snow Cover, the wind drops, the camera slows
//   29 - 41  rising: the garden regrows through Styles, faster and faster: low-poly, stylized, whimsical
//   41 - 52  climax: night, Enchanted, the Inner Glow and bloom rise, fireflies, lanterns, a crane up
//   52 - 60  resolve: Stylized Painterly at dawn with the package name, then everything sinks back into the
//            ground for the opening shot (the loop is seamless).
// Query parameters: ?live=1 plays in real time (loops); ?t=<s> shows one moment (a still); ?cam=x,y,z,tx,ty,tz
// pins the camera (position, target) to look at one part of the garden.
// The page exposes window.promo: once status is 'ready', `frames` is the frame count and `show(i)` sets up and
// draws frame i. Frames must be shown in order for Wind Bursts (a still only shows the frame).
import * as THREE from 'three/webgpu';
import { dot, float, max, mix, normalize, positionLocal, pow, uniform } from 'three/tsl';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  createForest,
  createPlant,
  createRandom,
  sceneWind,
  setSceneShaderHooks,
  stackShaderHooks,
  Wind,
  type Forest,
  type ClimberSkeleton,
  type ForestPlacement,
  type Host,
  type Plant,
  type PlantDefinition,
  type PlantStyle,
} from '@casmo/tree.js';
import { SUGGESTED_PLANT_EFFECTS } from '@casmo/tree.js/effects';
import { createScenePipeline, SUGGESTED_SCENE_EFFECTS, type SceneEffectsSettings } from '@casmo/tree.js/scene';
import {
  birch,
  bostonIvy,
  cherry,
  chineseWisteria,
  clematisMontana,
  climbingRose,
  commonIvy,
  hydrangea,
  maple,
  oak,
  pine,
  rugosaRose,
  spruce,
  virginiaCreeper,
} from '@casmo/tree.js/species';
import lowPoly from '@casmo/tree.js/styles/low-poly';
import stylized from '@casmo/tree.js/styles/stylized';
import realistic from '@casmo/tree.js/styles/realistic';
import whimsical from '@casmo/tree.js/styles/whimsical';
import enchanted from '@casmo/tree.js/styles/enchanted';
import stylizedPainterly from '@casmo/tree.js/styles/stylized-painterly';
import { sceneSnow, sceneWetness, snowCoverHooks, wetnessHooks } from '@casmo/tree.js/weather';
import { envelope, loopTime, sample, sampleColor, type Key } from '../promo-video/timeline';
import { ASSETS, assetPath, type AssetName } from './assets.mjs';
import { createParticles, type ParticleSpec } from './particles';
import { cameraAt, DURATION, endCard, FPS, FRAMES, framing } from './timeline';

type StyleName = keyof typeof SUGGESTED_SCENE_EFFECTS;

declare global {
  interface Window {
    promo: { status: 'loading' | 'ready' | 'error'; frames?: number; fps?: number; error?: string; show?: (frame: number) => Promise<void> };
  }
}

window.promo = { status: 'loading' };
const params = new URLSearchParams(location.search);
/** ?cam=x,y,z,tx,ty,tz: a fixed camera (position, target), to look at one part of the garden. */
const debugCamera = params.get('cam')?.split(',').map(Number);

// ---------------------------------------------------------------------------------------------
// The garden: where the props stand (x, z, turn about y) and what grows on them.

interface PropPlacement {
  asset: AssetName;
  position: [number, number, number];
  rotation?: number;
  scale?: number;
}

const PROPS: PropPlacement[] = [
  { asset: 'ruin', position: [-6.2, 0, -3.2], rotation: 0.75 },
  { asset: 'pergola', position: [6.4, 0, 1.4], rotation: -0.3 },
  { asset: 'fence', position: [-4.6, 0, 5.4], rotation: 2.4 },
  { asset: 'lowWall', position: [-1.5, 0, -7.3], rotation: 0.15 },
  { asset: 'lowWall', position: [-3.45, 0, -6.9], rotation: 0.25 },
  { asset: 'lantern', position: [3.3, 0, 4.4], rotation: -2.4 },
  { asset: 'lantern', position: [-3.7, 0, -0.6], rotation: 1.6 },
  { asset: 'lantern', position: [6.4, 0, -3.4], rotation: -1.2 },
  { asset: 'bench', position: [-1.5, 0, -4.3], rotation: 0.1 },
  { asset: 'birdbath', position: [2.6, 0, 2.3] },
  { asset: 'well', position: [-7.6, 0, 2.2], rotation: 1.2 },
  { asset: 'rock', position: [-2.2, 0, 1.8], rotation: 0.5 },
  { asset: 'rock', position: [15.5, 0, 9.5], rotation: 2.2, scale: 1.6 },
  { asset: 'gardenRock', position: [1.6, 0, -1.6], rotation: 1 },
  { asset: 'gardenRock', position: [-6.2, 0, -5.6], rotation: 2, scale: 1.3 },
  { asset: 'toadstool', position: [-5.2, 0, -1.4] },
  { asset: 'toadstool', position: [-4.9, 0, -1.0], rotation: 1, scale: 0.7 },
  { asset: 'toadstool', position: [1.2, 0, 1.2], rotation: 2, scale: 0.8 },
];

/** Stepping stones from the front of the garden to the oak. */
const PATH: [number, number][] = [
  [0.6, 11], [0.2, 9.8], [0.5, 8.6], [0.1, 7.4], [0.5, 6.2], [0.3, 5.0], [0.9, 3.9], [1.2, 2.9],
];

/** Who climbs what: the Host is a prop (by its index in PROPS) or the hero tree. */
interface ClimberSpec {
  species: 'commonIvy' | 'bostonIvy' | 'virginiaCreeper' | 'chineseWisteria' | 'clematisMontana' | 'climbingRose';
  /** The Rooting Point, world space (m). */
  at: [number, number, number];
  host: number | 'hero';
  seed: number;
  reach?: number;
  mode?: 'auto' | 'climb' | 'trail';
  /** Tie-in points (world space), for the rose. */
  points?: [number, number, number][];
  /** When it starts to grow, after the hero, as a share of the act's build time (0..1). */
  delay: number;
}

const CLIMBERS: ClimberSpec[] = [
  { species: 'commonIvy', at: [0.55, 0, 0.45], host: 'hero', seed: 3, delay: 0.35 },
  { species: 'bostonIvy', at: [-5.5, 0, -2.6], host: 0, seed: 2, reach: 6, delay: 0.25 },
  { species: 'virginiaCreeper', at: [-7.0, 0, -4.0], host: 0, seed: 4, reach: 6, delay: 0.3 },
  { species: 'chineseWisteria', at: [5.55, 0, 2.55], host: 1, seed: 3, delay: 0.4 },
  { species: 'clematisMontana', at: [7.5, 0, 1.75], host: 1, seed: 1, delay: 0.5 },
  {
    species: 'climbingRose',
    at: [-4.2, 0, 4.7],
    host: 2,
    seed: 2,
    delay: 0.45,
    points: [[-4.7, 0.8, 5.3], [-3.7, 0.95, 4.4]],
  },
  { species: 'commonIvy', at: [-1.6, 0, -6.95], host: 3, seed: 6, reach: 2.5, mode: 'climb', delay: 0.55 },
];

const SHRUBS: { species: 'hydrangea' | 'rugosaRose'; at: [number, number, number]; seed: number; delay: number }[] = [
  { species: 'hydrangea', at: [-3.4, 0, -2.4], seed: 1, delay: 0.2 },
  { species: 'hydrangea', at: [4.6, 0, -3.0], seed: 4, delay: 0.3 },
  { species: 'hydrangea', at: [-7.4, 0, -0.6], seed: 7, delay: 0.4 },
  { species: 'rugosaRose', at: [-2.4, 0, 3.4], seed: 2, delay: 0.25 },
  { species: 'rugosaRose', at: [3.2, 0, 5.8], seed: 5, delay: 0.35 },
  { species: 'rugosaRose', at: [7.6, 0, 3.4], seed: 3, delay: 0.45 },
];

/**
 * The Styles whose hero tree carries riding ivy. A Climber riding a Stylized Painterly Tree draws its leaves with
 * more vertex attributes than WebGPU allows (16: aMass and aPaint get locations 16 and 17), so there it is left out.
 */
const RIDES: StyleName[] = ['realistic', 'low-poly', 'stylized', 'whimsical', 'enchanted'];

/** The Seed each Climber grows from (picked once, see createGarden). */
const chosenSeeds = new Map<ClimberSpec, number>();

const CLIMBER_SPECIES = { commonIvy, bostonIvy, virginiaCreeper, chineseWisteria, clematisMontana, climbingRose };
const SHRUB_SPECIES = { hydrangea, rugosaRose };

// ---------------------------------------------------------------------------------------------
// The script: one garden per Style, each grown and taken back.

interface GardenAct {
  style: StyleName;
  styleOf: PlantStyle;
  hero: (style: PlantStyle) => PlantDefinition;
  heroSeed: number;
  /** When the Style's Scene Pipeline takes over (the old garden is then about gone). */
  from: number;
  /** Growth starts (hero first). */
  grow: number;
  /** Seconds the whole garden takes to grow in (the hero takes 45 %, the others follow by their delay). */
  build: number;
  /** When it starts to sink back, and how long that takes. */
  shrink: number;
  shrinkTime: number;
  season: Key<number>[];
  glow?: Key<number>[];
  forest: { species: PlantDefinition[]; seed: number };
}

/** Trees of every Style, drawn at 7-9 m (Target Height), the backdrop at 7-12 m. */
const HERO_HEIGHT: [number, number] = [7.5, 8.5];
const FOREST_HEIGHT: [number, number] = [7, 12];

const ACTS: GardenAct[] = [
  {
    style: 'realistic',
    styleOf: realistic,
    hero: (style) => style.apply(oak, undefined, { targetHeight: HERO_HEIGHT }),
    heroSeed: 3,
    from: 0,
    grow: 0.05,
    build: 13,
    shrink: 27.6,
    shrinkTime: 1.6,
    season: [
      { t: 0, value: 0.06 }, { t: 7, value: 0.16 }, { t: 13, value: 0.3 }, { t: 16, value: 0.42 },
      { t: 19, value: 0.6 }, { t: 22.5, value: 0.7 }, { t: 25, value: 0.82 }, { t: 29, value: 0.9 },
    ],
    forest: { species: [realistic.apply(birch, undefined, { targetHeight: FOREST_HEIGHT }), realistic.apply(spruce, undefined, { targetHeight: FOREST_HEIGHT })], seed: 2 },
  },
  {
    style: 'low-poly',
    styleOf: lowPoly,
    hero: (style) => style.apply(cherry, undefined, { targetHeight: HERO_HEIGHT }),
    heroSeed: 3,
    from: 29.1,
    grow: 28.9,
    build: 2.2,
    shrink: 32.4,
    shrinkTime: 0.9,
    season: [{ t: 28.9, value: 0.05 }, { t: 33.3, value: 0.14 }],
    forest: { species: [lowPoly.apply(oak, undefined, { targetHeight: FOREST_HEIGHT }), lowPoly.apply(pine, undefined, { targetHeight: FOREST_HEIGHT })], seed: 3 },
  },
  {
    style: 'stylized',
    styleOf: stylized,
    hero: (style) => style.apply(maple, undefined, { targetHeight: HERO_HEIGHT }),
    heroSeed: 5,
    from: 33.25,
    grow: 33.05,
    build: 2.0,
    shrink: 36.35,
    shrinkTime: 0.85,
    season: [{ t: 33, value: 0.28 }, { t: 37.2, value: 0.36 }],
    forest: { species: [stylized.broadleaf, stylized.conifer].map((d) => stylized.apply(d, undefined, { targetHeight: FOREST_HEIGHT })), seed: 1 },
  },
  {
    style: 'whimsical',
    styleOf: whimsical,
    hero: (style) => style.apply(style.broadleaf, undefined, { targetHeight: HERO_HEIGHT }),
    heroSeed: 2,
    from: 37.15,
    grow: 36.95,
    build: 1.9,
    shrink: 40.4,
    shrinkTime: 0.9,
    season: [{ t: 37, value: 0.08 }, { t: 41.3, value: 0.3 }],
    forest: { species: [whimsical.broadleaf, whimsical.conifer].map((d) => whimsical.apply(d, undefined, { targetHeight: FOREST_HEIGHT })), seed: 14 },
  },
  {
    style: 'enchanted',
    styleOf: enchanted,
    hero: (style) => style.apply(style.broadleaf, undefined, { targetHeight: HERO_HEIGHT }),
    heroSeed: 1,
    from: 41.25,
    grow: 41.05,
    build: 4.5,
    shrink: 51.0,
    shrinkTime: 1.2,
    season: [{ t: 41, value: 0.3 }, { t: 46, value: 0.42 }, { t: 51, value: 0.62 }],
    glow: [{ t: 41, value: 0.2 }, { t: 45, value: 1.0 }, { t: 49.5, value: 2.6 }, { t: 51.2, value: 1.4 }],
    forest: { species: [oak, enchanted.conifer].map((d) => enchanted.apply(d, { materials: { innerGlow: { leaf: 0.35, veins: 0.4 } } }, { targetHeight: FOREST_HEIGHT })), seed: 5 },
  },
  {
    style: 'stylized-painterly',
    styleOf: stylizedPainterly,
    hero: (style) => style.apply(style.broadleaf, undefined, { targetHeight: HERO_HEIGHT }),
    heroSeed: 1,
    from: 52.15,
    grow: 51.95,
    build: 2.6,
    shrink: 57.0,
    shrinkTime: 1.6,
    season: [{ t: 52, value: 0.18 }, { t: 58.6, value: 0.3 }],
    forest: { species: [maple, stylizedPainterly.conifer].map((d) => stylizedPainterly.apply(d, undefined, { targetHeight: FOREST_HEIGHT })), seed: 6 },
  },
  // The last second: back in the first act's look, an empty stage (frame 3600 is frame 0 again).
];

/** Light and air over the loop (the last key matches the first, so the loop is seamless). */
const ENV = {
  /** Sky at the horizon and overhead. */
  horizon: [
    { t: 0, value: '#f2cfa8' }, { t: 4, value: '#e8dcc4' }, { t: 9, value: '#cfe2ee' }, { t: 15, value: '#cfe4f2' },
    { t: 18.5, value: '#e8d2a8' }, { t: 21.3, value: '#a9aeb2' }, { t: 24.2, value: '#b8c2cc' }, { t: 26, value: '#e4eaf0' },
    { t: 28.6, value: '#e4eaf0' }, { t: 29.4, value: '#d4ecf8' }, { t: 32.6, value: '#d4ecf8' }, { t: 33.4, value: '#fbe6c2' },
    { t: 36.4, value: '#fbe6c2' }, { t: 37.3, value: '#ffe0f0' }, { t: 40.4, value: '#ffe8d8' }, { t: 41.6, value: '#3c2a5e' },
    { t: 43, value: '#2a1d4a' }, { t: 50.6, value: '#2a1d4a' }, { t: 52.4, value: '#f6b98e' }, { t: 56, value: '#f8d2a8' },
    { t: 59.2, value: '#f2cfa8' },
  ],
  zenith: [
    { t: 0, value: '#7aa6d6' }, { t: 9, value: '#5c9ad8' }, { t: 15, value: '#4f90d6' }, { t: 18.5, value: '#7d9ac0' },
    { t: 21.3, value: '#5d6670' }, { t: 24.2, value: '#8796a6' }, { t: 26, value: '#a8bccf' }, { t: 28.6, value: '#a8bccf' },
    { t: 29.4, value: '#5fb2ea' }, { t: 32.6, value: '#5fb2ea' }, { t: 33.4, value: '#7ab4e0' }, { t: 36.4, value: '#7ab4e0' },
    { t: 37.3, value: '#b9a6f0' }, { t: 40.4, value: '#c6b2f2' }, { t: 41.6, value: '#120c2a' }, { t: 43, value: '#070514' },
    { t: 50.6, value: '#070514' }, { t: 52.4, value: '#6f86c0' }, { t: 56, value: '#7fa0d0' }, { t: 59.2, value: '#7aa6d6' },
  ],
  ground: [
    { t: 0, value: '#6f8f4a' }, { t: 10, value: '#5f8f3e' }, { t: 16, value: '#6a8a3a' }, { t: 19.5, value: '#8a7a3e' },
    { t: 23, value: '#6c5a34' }, { t: 25.6, value: '#e8eef4' }, { t: 28.6, value: '#e8eef4' }, { t: 29.6, value: '#7cb850' },
    { t: 32.6, value: '#7cb850' }, { t: 33.4, value: '#78a84c' }, { t: 36.4, value: '#78a84c' }, { t: 37.3, value: '#a6d67c' },
    { t: 40.4, value: '#a6d67c' }, { t: 41.8, value: '#1e2236' }, { t: 50.6, value: '#1e2236' }, { t: 52.6, value: '#7f9a56' },
    { t: 59.2, value: '#6f8f4a' },
  ],
  sunColor: [
    { t: 0, value: '#ffc68a' }, { t: 5, value: '#ffe4c0' }, { t: 12, value: '#fff4e4' }, { t: 18.5, value: '#ffcf8a' },
    { t: 21.3, value: '#c8d0d8' }, { t: 25, value: '#e8f0ff' }, { t: 29.4, value: '#ffffff' }, { t: 37.3, value: '#fff0f6' },
    { t: 40.4, value: '#ffe8e0' }, { t: 41.8, value: '#8fa0ff' }, { t: 50.6, value: '#8fa0ff' }, { t: 52.4, value: '#ffb27a' },
    { t: 59.2, value: '#ffc68a' },
  ],
  sun: [
    { t: 0, value: 2.2 }, { t: 6, value: 3.0 }, { t: 18.5, value: 3.0 }, { t: 21.3, value: 0.9 }, { t: 23.8, value: 1.0 },
    { t: 25.5, value: 2.2 }, { t: 28.6, value: 2.2 }, { t: 29.4, value: 3.1 }, { t: 40.4, value: 3.0 }, { t: 41.8, value: 0.3 },
    { t: 50.6, value: 0.3 }, { t: 52.6, value: 2.4 }, { t: 59.2, value: 2.2 },
  ],
  /** Sun height (elevation, radians) and direction (azimuth, radians): low at dawn for long shadows. */
  sunElevation: [
    { t: 0, value: 0.32 }, { t: 8, value: 0.75 }, { t: 15, value: 0.95 }, { t: 19, value: 0.55 }, { t: 26, value: 0.45 },
    { t: 30, value: 0.85 }, { t: 40, value: 0.85 }, { t: 42, value: 0.7 }, { t: 51, value: 0.7 }, { t: 52.6, value: 0.3 },
    { t: 59.2, value: 0.32 },
  ],
  sunAzimuth: [{ t: 0, value: -0.9 }, { t: 18, value: 0.4 }, { t: 29, value: 0.9 }, { t: 41, value: 1.6 }, { t: 51, value: 2.0 }, { t: 52.6, value: -1.1 }, { t: 59.2, value: -0.9 }],
  hemi: [
    { t: 0, value: 1.1 }, { t: 6, value: 1.4 }, { t: 21.3, value: 1.2 }, { t: 25.5, value: 1.6 }, { t: 29.4, value: 1.5 },
    { t: 40.4, value: 1.6 }, { t: 41.8, value: 0.14 }, { t: 50.6, value: 0.14 }, { t: 52.6, value: 1.2 }, { t: 59.2, value: 1.1 },
  ],
  wind: [
    { t: 0, value: 0.12 }, { t: 12, value: 0.25 }, { t: 17, value: 0.5 }, { t: 20, value: 0.8 }, { t: 23.5, value: 0.6 },
    { t: 25.5, value: 0.15 }, { t: 29, value: 0.15 }, { t: 37, value: 0.4 }, { t: 39.5, value: 0.75 }, { t: 41, value: 0.25 },
    { t: 50, value: 0.3 }, { t: 53, value: 0.2 }, { t: 59.2, value: 0.12 },
  ],
  wetness: [{ t: 20.6, value: 0 }, { t: 22.2, value: 0.9 }, { t: 24.2, value: 0.75 }, { t: 25.6, value: 0 }],
  snow: [{ t: 24.4, value: 0 }, { t: 26.4, value: 0.95 }, { t: 28.4, value: 0.95 }, { t: 29.2, value: 0 }],
  /** Lantern light at night. */
  lanterns: [{ t: 40.8, value: 0 }, { t: 42.4, value: 1 }, { t: 51.2, value: 1 }, { t: 52.6, value: 0 }],
  /** Enchanted bloom, rising to the climax. */
  bloom: [{ t: 41, value: 0.35 }, { t: 45, value: 0.6 }, { t: 49.5, value: 1.05 }, { t: 51.2, value: 0.7 }],
  /** Fog distances (the far fog thickens in the storm and the snow). */
  fogFar: [{ t: 0, value: 85 }, { t: 9, value: 120 }, { t: 19, value: 110 }, { t: 22, value: 70 }, { t: 26, value: 80 }, { t: 29.4, value: 120 }, { t: 41.5, value: 90 }, { t: 52.6, value: 100 }, { t: 59.2, value: 85 }],
  mist: [{ t: 0, value: 0.75 }, { t: 6, value: 0.4 }, { t: 12, value: 0.2 }, { t: 21, value: 0.45 }, { t: 25, value: 0.3 }, { t: 29.4, value: 0.15 }, { t: 41.5, value: 0.6 }, { t: 51, value: 0.6 }, { t: 53, value: 0.5 }, { t: 59.2, value: 0.75 }],
} satisfies Record<string, Key<number>[] | Key<string>[]>;

const PARTICLES: ParticleSpec[] = [
  { kind: 'pollen', keys: [{ t: 0, value: 0.5 }, { t: 3, value: 0.8 }, { t: 12, value: 0.6 }, { t: 15.5, value: 0 }, { t: 57.5, value: 0 }, { t: 59.9, value: 0.5 }] },
  { kind: 'petals', keys: [{ t: 6.5, value: 0 }, { t: 8.5, value: 0.9 }, { t: 12.5, value: 0.6 }, { t: 14, value: 0 }, { t: 29.6, value: 0 }, { t: 30.6, value: 0.8 }, { t: 32.4, value: 0.5 }, { t: 33, value: 0 }] },
  { kind: 'leaves', keys: [{ t: 17.5, value: 0 }, { t: 19, value: 1 }, { t: 22.5, value: 0.9 }, { t: 24.2, value: 0 }] },
  { kind: 'rain', keys: [{ t: 20.6, value: 0 }, { t: 21.4, value: 1 }, { t: 23.6, value: 1 }, { t: 24.4, value: 0 }] },
  { kind: 'snow', keys: [{ t: 24.2, value: 0 }, { t: 25.2, value: 1 }, { t: 28.4, value: 1 }, { t: 29.1, value: 0 }] },
  { kind: 'confetti', keys: [{ t: 38.2, value: 0 }, { t: 38.8, value: 1 }, { t: 40, value: 0.7 }, { t: 40.8, value: 0 }] },
  { kind: 'fireflies', keys: [{ t: 41.6, value: 0 }, { t: 43.5, value: 1 }, { t: 50.8, value: 1 }, { t: 52.2, value: 0 }] },
  { kind: 'motes', keys: [{ t: 52, value: 0 }, { t: 53.5, value: 0.9 }, { t: 56.5, value: 0.7 }, { t: 58.4, value: 0 }] },
];

/** Wind Bursts (Wind time = video time): the autumn storm and the whimsical gusts. */
const BURSTS = [
  { t: 18.4, x: -4, z: 2, strength: 1.2 },
  { t: 19.8, x: 4, z: -2, strength: 1.5 },
  { t: 21.2, x: 0, z: 4, strength: 1.3 },
  { t: 38.3, x: -3, z: 2, strength: 1.4 },
  { t: 39.3, x: 3, z: -1, strength: 1.4 },
];

// ---------------------------------------------------------------------------------------------
// Building the stage.

const loader = new GLTFLoader();

async function loadAsset(name: AssetName): Promise<THREE.Object3D> {
  const gltf = await loader.loadAsync(`/${assetPath(name)}`);
  gltf.scene.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
  return gltf.scene;
}

interface Garden {
  act: GardenAct;
  /** Each Plant with its distance from the centre (0..1) and its start delay (share of the build). */
  plants: { plant: Plant; delay: number; distance: number; hero: boolean }[];
  forests: { forest: Forest; distance: Map<string | number, number> }[];
}

const INNER = 20;
const SPREAD = 42;

function createGarden(act: GardenAct, world: THREE.Group, propObjects: THREE.Object3D[], wind: Wind, ringWind: Wind): Garden {
  const style = act.styleOf;
  const hero = createPlant(act.hero(style), { seed: act.heroSeed, growth: 0, season: act.season[0]!.value, wind });
  world.add(hero);
  hero.updateMatrixWorld(true);
  const plants: Garden['plants'] = [{ plant: hero, delay: 0, distance: 0, hero: true }];
  const glowDim = act.style === 'enchanted' ? { materials: { innerGlow: { leaf: 0.8, veins: 0.8 } } } : undefined;
  for (const spec of CLIMBERS) {
    if (spec.host === 'hero' && !RIDES.includes(act.style)) continue;
    const definition = style.apply(CLIMBER_SPECIES[spec.species], glowDim);
    const hostObject = spec.host === 'hero' ? hero : propObjects[spec.host]!;
    const host: Host = { objects: [hostObject] };
    if (spec.points) {
      // Tie-in points local to the fence, so they move with it.
      host.points = spec.points.map((position, i) => ({ name: `tie${i}`, object: hostObject, position: hostObject.worldToLocal(new THREE.Vector3(...position)).toArray() }));
    }
    const at = rootOn(hostObject, spec.at, spec.species === 'climbingRose' ? 0.18 : 0.08);
    const grow = (seed: number) => rootedAt(at, hostObject, () => createPlant(definition, { seed, host, reach: spec.reach, mode: spec.mode, growth: 0, wind, watchHost: false, worker: false }));
    // The first garden picks the Seed (of three) that climbs highest on this Host; the others keep it.
    let seed = chosenSeeds.get(spec);
    let plant: Plant;
    if (seed === undefined) {
      const tries = [spec.seed, spec.seed + 1, spec.seed + 2].map((s) => ({ seed: s, plant: grow(s) }));
      tries.sort((a, b) => topOf(b.plant) - topOf(a.plant));
      for (const other of tries.slice(1)) other.plant.dispose();
      seed = tries[0]!.seed;
      plant = tries[0]!.plant;
      chosenSeeds.set(spec, seed);
    } else {
      plant = grow(seed);
    }
    plant.position.set(...at);
    world.add(plant);
    plants.push({ plant, delay: spec.delay, distance: Math.hypot(spec.at[0], spec.at[2]) / 12, hero: false });
  }
  for (const spec of SHRUBS) {
    const plant = createPlant(style.apply(SHRUB_SPECIES[spec.species], glowDim), { seed: spec.seed, growth: 0, wind });
    plant.position.set(...spec.at);
    plant.rotation.y = spec.seed * 1.3;
    world.add(plant);
    plants.push({ plant, delay: spec.delay, distance: Math.hypot(spec.at[0], spec.at[2]) / 12, hero: false });
  }
  for (const { plant } of plants) plant.visible = false;

  const random = createRandom(act.forest.seed * 101);
  const forests = act.forest.species.map((definition, d) => {
    const placements: ForestPlacement[] = [];
    const distance = new Map<string | number, number>();
    for (let i = 0; i < 44; i++) {
      const r = INNER + SPREAD * random.next() ** 0.8;
      const a = random.range(0, Math.PI * 2);
      const id = `${d}-${i}`;
      placements.push({ id, position: [Math.cos(a) * r, 0, Math.sin(a) * r], rotation: random.range(0, Math.PI * 2), scale: random.range(0.8, 1.25) });
      distance.set(id, (r - INNER) / SPREAD);
    }
    const forest = createForest(definition, placements, { variants: 4, seed: act.forest.seed * 10 + d, growth: 0, season: act.season[0]!.value, wind: ringWind });
    forest.traverse((child) => (child.castShadow = false));
    forest.visible = false;
    world.add(forest);
    return { forest, distance };
  });
  return { act, plants, forests };
}

/**
 * A Rooting Point `gap` metres in front of the Host surface nearest to `near` (on the ground): rays are cast
 * round it, level, 30 cm up. A Climber settles on the nearest Host surface, so it is rooted right at it, as
 * on the Tree Site's Demo Host (10 cm in front of the wall).
 */
function rootOn(host: THREE.Object3D, near: [number, number, number], gap: number): [number, number, number] {
  host.updateMatrixWorld(true);
  const raycaster = new THREE.Raycaster();
  // Above the rubble at a wall's foot first (rays at 1 m), then low for a low wall.
  for (const height of [1, 0.3]) {
    const origin = new THREE.Vector3(near[0], height, near[2]);
    let best: THREE.Intersection | null = null;
    for (let i = 0; i < 128; i++) {
      const a = (i / 128) * Math.PI * 2;
      raycaster.set(origin, new THREE.Vector3(Math.cos(a), 0, Math.sin(a)));
      raycaster.far = 2.5;
      const hit = raycaster.intersectObject(host, true)[0];
      if (hit && (!best || hit.distance < best.distance)) best = hit;
    }
    if (!best) continue;
    const back = origin.clone().sub(best.point).setY(0).normalize();
    return [best.point.x + back.x * gap, 0, best.point.z + back.z * gap];
  }
  return near;
}

/** The highest point (m, in its own space) a Climber's Strands reach. */
function topOf(plant: Plant): number {
  const skeleton = plant.data.skeleton as ClimberSkeleton;
  let top = 0;
  for (const strand of skeleton.strands) for (const node of strand.nodes) top = Math.max(top, node.position[1]);
  return top;
}

/**
 * Creates a Climber rooted at `at` (world space). A Climber roots at its own position when it is created (its
 * origin, as it is not in the scene yet), so its Host is moved by -at for the moment of creation; the Climber
 * is then placed at `at`, and as its Strands are stored in its own space it sits on the Host where it belongs.
 */
function rootedAt(at: [number, number, number], host: THREE.Object3D, create: () => Plant): Plant {
  const saved = host.position.clone();
  host.position.sub(new THREE.Vector3(...at));
  host.updateMatrixWorld(true);
  try {
    return create();
  } finally {
    host.position.copy(saved);
    host.updateMatrixWorld(true);
  }
}

/** A sky dome: a horizon-to-zenith gradient with a soft glow round the sun. */
function createSky() {
  const horizon = uniform(new THREE.Color('#f2cfa8'));
  const zenith = uniform(new THREE.Color('#7aa6d6'));
  const sunDir = uniform(new THREE.Vector3(0, 1, 0));
  const sunGlow = uniform(new THREE.Color('#ffd6a0'));
  const material = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false });
  const dir = normalize(positionLocal);
  const up = max(dir.y, float(0));
  const gradient = mix(horizon, zenith, pow(up, float(0.55)));
  const toward = max(dot(dir, sunDir), float(0));
  const glow = pow(toward, float(12)).mul(0.35).add(pow(toward, float(300)).mul(1.2));
  material.colorNode = gradient.add(sunGlow.mul(glow));
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(320, 48, 24), material);
  mesh.renderOrder = -1;
  mesh.frustumCulled = false;
  return { mesh, horizon, zenith, sunDir, sunGlow };
}

/** Points on the ground (r from 2 to 19 m) away from the props, the path and the plants. */
function scatter(count: number, seed: number, minR: number, maxR: number, avoid: [number, number, number][]): [number, number][] {
  const random = createRandom(seed);
  const points: [number, number][] = [];
  let guard = 0;
  while (points.length < count && guard++ < count * 40) {
    const r = minR + (maxR - minR) * Math.sqrt(random.next());
    const a = random.range(0, Math.PI * 2);
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (avoid.some(([ax, az, ar]) => (x - ax) ** 2 + (z - az) ** 2 < ar * ar)) continue;
    points.push([x, z]);
  }
  return points;
}

/** A prop's mesh drawn many times (grass, ferns): merged into one InstancedMesh per sub-mesh. */
function instance(source: THREE.Object3D, spots: { x: number; z: number; scale: number; turn: number }[], group: THREE.Group): THREE.InstancedMesh[] {
  const meshes: THREE.InstancedMesh[] = [];
  source.updateMatrixWorld(true);
  source.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh) return;
    const instanced = new THREE.InstancedMesh(mesh.geometry, (mesh.material as THREE.Material).clone(), spots.length);
    const base = mesh.matrixWorld.clone();
    const m = new THREE.Matrix4();
    spots.forEach((spot, i) => {
      m.compose(new THREE.Vector3(spot.x, 0, spot.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), spot.turn), new THREE.Vector3().setScalar(spot.scale));
      instanced.setMatrixAt(i, m.multiply(base));
    });
    instanced.receiveShadow = true;
    instanced.castShadow = false;
    group.add(instanced);
    meshes.push(instanced);
  });
  return meshes;
}

/** The Scene Effects of a Style at time t: the suggestion with fog fitted to this stage. */
function sceneEffectsAt(style: StyleName, t: number): SceneEffectsSettings {
  const suggested = SUGGESTED_SCENE_EFFECTS[style];
  const far = sample(ENV.fogFar, t);
  const mistStrength = sample(ENV.mist, t);
  const mist = { height: 1.6, strength: mistStrength, near: 9, far: 55 };
  const fog = { ...suggested.fog, near: 24, far, mist };
  if (style === 'enchanted') {
    return { ...suggested, bloom: { ...suggested.bloom!, strength: sample(ENV.bloom, t) }, fog: { ...fog, color: '#3a2266' } };
  }
  if (style === 'realistic') {
    // Fog the colour of the horizon (set per frame below) and a brighter neutral curve for the dawn opening.
    return { ...suggested, fog: { ...fog, color: undefined } };
  }
  if (style === 'whimsical') return { ...suggested, fog: { ...fog, near: 30, far: far + 40, color: '#fdf0f8' } };
  return { ...suggested, fog: { ...fog, color: undefined } };
}

async function main(): Promise<void> {
  const renderer = new THREE.WebGPURenderer({ antialias: false });
  renderer.setPixelRatio(1);
  renderer.setSize(innerWidth, innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  document.body.appendChild(renderer.domElement);
  await renderer.init();

  // Snow and rain on every plant (both at 0 most of the time: then they draw exactly as without).
  setSceneShaderHooks(stackShaderHooks(snowCoverHooks(), wetnessHooks({ darkening: 0.45, sheen: 0.7 })));

  const scene = new THREE.Scene();
  const fogColor = new THREE.Color('#f2cfa8');
  scene.background = fogColor;
  const sky = createSky();
  scene.add(sky.mesh);
  const hemi = new THREE.HemisphereLight('#ffffff', '#6a7a4a', 1.2);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff4e0', 3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 90 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);

  const frame = framing(innerWidth / innerHeight);
  const camera = new THREE.PerspectiveCamera(frame.fov, innerWidth / innerHeight, 0.1, 700);

  const world = new THREE.Group();
  scene.add(world);

  // The ground: a big disc, darker and greener in the garden, with a little colour noise.
  const groundColor = uniform(new THREE.Color('#6f8f4a'));
  const groundMaterial = new THREE.MeshStandardNodeMaterial({ roughness: 1 });
  const r = positionLocal.xz.length();
  const patch = positionLocal.x.mul(0.37).sin().mul(positionLocal.z.mul(0.29).cos()).mul(0.06);
  groundMaterial.colorNode = groundColor.mul(mix(float(0.82), float(1), r.div(14).clamp(0, 1)).add(patch));
  const ground = new THREE.Mesh(new THREE.CircleGeometry(300, 128).rotateX(-Math.PI / 2), groundMaterial);
  ground.receiveShadow = true;
  world.add(ground);

  // Props.
  const sources = Object.fromEntries(await Promise.all((Object.keys(ASSETS) as AssetName[]).map(async (name) => [name, await loadAsset(name)] as const))) as Record<AssetName, THREE.Object3D>;
  const propObjects = PROPS.map((placement) => {
    const object = sources[placement.asset].clone(true);
    object.position.set(...placement.position);
    object.rotation.y = placement.rotation ?? 0;
    object.scale.setScalar(placement.scale ?? 1);
    world.add(object);
    return object;
  });
  // Wires on the pergola's outer side (3 mm, the clematis' Supports: its posts are too thick for a leaf-stalk Twiner).
  const steel = new THREE.MeshStandardNodeMaterial({ color: '#3d3f44', roughness: 0.5, metalness: 0.6 });
  const pergola = propObjects[PROPS.findIndex((p) => p.asset === 'pergola')]!;
  for (const z of [-0.6, -0.3, 0, 0.3, 0.6]) {
    const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 3.35, 5), steel);
    wire.position.set(1.04, 1.675, z);
    pergola.add(wire);
  }
  for (const y of [1.2, 2.4]) {
    const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 1.4, 5), steel);
    wire.rotation.x = Math.PI / 2;
    wire.position.set(1.04, y, 0);
    pergola.add(wire);
  }
  for (const [x, z] of PATH) {
    const stone = sources.pathStone.clone(true);
    stone.position.set(x, 0, z);
    stone.rotation.y = x * 7 + z;
    world.add(stone);
  }
  world.updateMatrixWorld(true);

  // Lanterns: a warm light and a glowing head each, on at night.
  const lanternGlow = new THREE.MeshBasicNodeMaterial({ color: '#ffb35c' });
  const lanternColor = uniform(new THREE.Color('#000000'));
  lanternGlow.colorNode = lanternColor;
  const lanternLights: THREE.PointLight[] = [];
  PROPS.forEach((placement, i) => {
    if (placement.asset !== 'lantern') return;
    const head = propObjects[i]!.getObjectByName('lantern-head') ?? propObjects[i]!.getObjectByName('lantern');
    const position = new THREE.Vector3();
    if (head) new THREE.Box3().setFromObject(head).getCenter(position);
    else propObjects[i]!.getWorldPosition(position).add(new THREE.Vector3(0, 1.8, 0));
    const light = new THREE.PointLight('#ffb35c', 0, 9, 1.6);
    light.position.copy(position);
    world.add(light);
    lanternLights.push(light);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 8), lanternGlow);
    bulb.position.copy(position);
    world.add(bulb);
  });

  // Grass and ferns round the garden, away from the props and the path.
  const avoid: [number, number, number][] = [
    ...PROPS.map((p): [number, number, number] => [p.position[0], p.position[2], p.asset === 'ruin' || p.asset === 'pergola' ? 1.8 : 0.8]),
    ...PATH.map(([x, z]): [number, number, number] => [x, z, 0.6]),
    [0, 0, 1.3],
  ];
  const grassSpots = scatter(900, 11, 1.6, 21, avoid).map(([x, z], i) => ({ x, z, scale: 0.8 + ((i * 37) % 10) / 14, turn: i * 2.39 }));
  const grass = instance(sources.grass, grassSpots, world);
  const fernSpots = scatter(46, 23, 3, 13, avoid).map(([x, z], i) => ({ x, z, scale: 0.7 + ((i * 13) % 7) / 12, turn: i * 1.7 }));
  const ferns = instance(sources.fern, fernSpots, world);
  const greenery = [...grass, ...ferns].map((mesh) => mesh.material as THREE.MeshStandardMaterial);

  // The gardens (one per Style), the backdrop wind and the particles.
  const ringWind = new Wind();
  const gardens = ACTS.map((act) => createGarden(act, world, propObjects, sceneWind, ringWind));
  const particleTop = 14;
  const particles = PARTICLES.map((spec) => createParticles(spec, world, particleTop));
  await Promise.all(gardens.flatMap((garden) => [...garden.plants.map(({ plant }) => plant.ready), ...garden.forests.map(({ forest }) => forest.ready)]));

  // The end card: only the package name.
  const card = document.createElement('div');
  card.textContent = '@casmo/tree.js';
  const size = Math.round(Math.min(innerWidth, innerHeight) * 0.058);
  Object.assign(card.style, {
    position: 'fixed', left: '0', right: '0', bottom: innerWidth < innerHeight ? '22%' : '12%', textAlign: 'center',
    font: `600 ${size}px "Inter", "Helvetica Neue", "Segoe UI", Arial, sans-serif`, letterSpacing: '0.02em', color: '#fffaf2',
    textShadow: '0 2px 18px rgba(40, 20, 10, 0.55), 0 1px 3px rgba(40, 20, 10, 0.5)', opacity: '0', pointerEvents: 'none',
  });
  document.body.appendChild(card);

  const pipeline = createScenePipeline(renderer, scene, camera, { style: 'realistic', sun });
  let currentStyle: StyleName | null = null;

  for (const burst of BURSTS) {
    sceneWind.time = burst.t;
    sceneWind.burst({ x: burst.x, z: burst.z, strength: burst.strength });
  }
  sceneWind.set({ direction: [1, 0, -0.35] });
  ringWind.set({ direction: [1, 0, -0.35] });

  const tint = new THREE.Color();
  const white = new THREE.Color('#ffffff');
  const lookAt = new THREE.Vector3();
  const grassTint = [{ t: 0, value: '#d8f0b0' }, { t: 12, value: '#ffffff' }, { t: 18, value: '#ffffff' }, { t: 22, value: '#e8c890' }, { t: 25.6, value: '#f4f8ff' }, { t: 28.6, value: '#f4f8ff' }, { t: 29.6, value: '#ffffff' }, { t: 37.2, value: '#ffffff' }, { t: 37.6, value: '#d8ffb0' }, { t: 40.6, value: '#d8ffb0' }, { t: 41.6, value: '#9aa0d8' }, { t: 51, value: '#9aa0d8' }, { t: 52.6, value: '#ffe8c0' }, { t: 59.2, value: '#d8f0b0' }];

  /** Sets every uniform, visibility and transform for time t (seconds in the loop). */
  function setUp(time: number): void {
    const t = loopTime(time, DURATION);
    sceneWind.time = t;
    sceneWind.strength = sample(ENV.wind, t);
    ringWind.time = t;
    ringWind.strength = sceneWind.strength;
    sceneWetness.amount = sample(ENV.wetness, t);
    sceneSnow.amount = sample(ENV.snow, t);

    // Sky, fog, ground and light.
    sky.horizon.value.setRGB(...sampleColor(ENV.horizon, t), THREE.SRGBColorSpace);
    sky.zenith.value.setRGB(...sampleColor(ENV.zenith, t), THREE.SRGBColorSpace);
    fogColor.copy(sky.horizon.value);
    tint.setRGB(...sampleColor(ENV.ground, t), THREE.SRGBColorSpace);
    groundColor.value.copy(tint);
    hemi.groundColor.copy(tint).multiplyScalar(0.8);
    hemi.color.copy(sky.zenith.value).lerp(white, 0.55);
    hemi.intensity = sample(ENV.hemi, t);
    sun.color.setRGB(...sampleColor(ENV.sunColor, t), THREE.SRGBColorSpace);
    sun.intensity = sample(ENV.sun, t);
    const elevation = sample(ENV.sunElevation, t);
    const azimuth = sample(ENV.sunAzimuth, t);
    const dir = new THREE.Vector3(Math.sin(azimuth) * Math.cos(elevation), Math.sin(elevation), Math.cos(azimuth) * Math.cos(elevation));
    sun.position.copy(dir).multiplyScalar(40);
    sun.target.position.set(0, 0, 0);
    sky.sunDir.value.copy(dir);
    sky.sunGlow.value.copy(sun.color).multiplyScalar(Math.min(1, sun.intensity / 2.5));
    tint.setRGB(...sampleColor(grassTint, t), THREE.SRGBColorSpace);
    for (const material of greenery) material.color.copy(tint);

    const lanterns = sample(ENV.lanterns, t);
    for (const light of lanternLights) light.intensity = lanterns * (14 + 2 * Math.sin(t * 9 + light.position.x));
    lanternColor.value.set('#ffb35c').multiplyScalar(lanterns * 4);

    // The camera glides.
    const shot = cameraAt(t, frame.widen);
    camera.position.set(...(debugCamera?.slice(0, 3) ?? shot.position) as [number, number, number]);
    camera.lookAt(lookAt.set(...(debugCamera?.slice(3, 6) ?? shot.target) as [number, number, number]));

    // The gardens.
    for (const garden of gardens) {
      const { act } = garden;
      const season = sample(act.season, t);
      const glow = act.glow ? sample(act.glow, t) : null;
      for (const { plant, delay, distance, hero } of garden.plants) {
        const start = act.grow + delay * act.build;
        const duration = hero ? act.build * 0.45 : act.build * (1 - delay);
        const out = act.shrink + (1 - Math.min(1, distance)) * act.shrinkTime * 0.35;
        const growth = envelope(t, [start, start + duration], [out, out + act.shrinkTime * 0.65]);
        plant.visible = growth > 0;
        if (!plant.visible) continue;
        plant.growth = growth;
        plant.season = season;
        if (glow !== null && plant.innerGlow) plant.innerGlow = { leaf: glow, veins: glow * 1.2 };
      }
      for (const { forest, distance } of garden.forests) {
        let any = false;
        for (const tree of forest.plants) {
          const d = distance.get(tree.placement.id!) ?? 1;
          const g0 = act.grow + 0.15 * act.build + d * 0.35 * act.build;
          const s0 = act.shrink + d * act.shrinkTime * 0.3;
          const growth = envelope(t, [g0, g0 + Math.max(1, act.build * 0.3)], [s0, s0 + act.shrinkTime * 0.6]);
          tree.growth = growth;
          tree.season = season;
          any ||= growth > 0;
        }
        forest.visible = any;
      }
    }

    for (const p of particles) p.update(t, sample(p.keys, t));
    card.style.opacity = endCard(t).toFixed(3);

    // The Style's Scene Pipeline: the act whose `from` was passed last (the opening act again at the end).
    let act = ACTS[0]!;
    for (const candidate of ACTS) if (t >= candidate.from) act = candidate;
    if (t >= 58.7) act = ACTS[0]!;
    if (act.style !== currentStyle) currentStyle = act.style;
    pipeline.set({ plantEffects: SUGGESTED_PLANT_EFFECTS[act.style], sceneEffects: sceneEffectsAt(act.style, t) });
  }

  // Compile everything once (every act's pipeline and materials) before the first real frame.
  for (const time of [2, 10, 22, 27, 31, 35, 39, 46, 54, 59]) {
    setUp(time);
    pipeline.render();
    await new Promise(requestAnimationFrame);
  }

  window.promo = {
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
  window.promo = { status: 'error', error: message };
  console.error(error);
});
