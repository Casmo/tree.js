import {
  CURRENT_SCHEMA_VERSION,
  type BranchLevelDefinition,
  type ClimberBlock,
  type ClimberDefinition,
  type TwiningDefinition,
  type FlowersDefinition,
  type FruitDefinition,
  type GroundTintDefinition,
  type HexColor,
  type InnerGlowDefinition,
  type Keyframe,
  type OcclusionDefinition,
  type CrownOutlineDefinition,
  type RootsDefinition,
  type ShrubDefinition,
  type TranslucencyDefinition,
  type TreeDefinition,
} from './types';

/** Defaults for one branching level; fills fields missing from a partial `branches[i]`. */
export const DEFAULT_BRANCH_LEVEL: BranchLevelDefinition = {
  count: 6,
  start: 0.35,
  end: 0.95,
  angle: 45,
  angleVariation: 0.2,
  spiral: 137.5,
  length: 0.5,
  lengthVariation: 0.2,
  radius: 0.6,
  taper: 0.3,
  sides: 6,
  sections: 5,
  bend: 0.1,
  gravity: 0.1,
};

/** Defaults for the fields of a `fruit` block (a Definition has no Fruit unless it has the block). */
export const DEFAULT_FRUIT: FruitDefinition = {
  type: 'round',
  count: 2,
  size: 0.12,
  sizeVariation: 0.2,
  hang: 0.7,
};

/** Defaults for the fields of a `flowers` block (a Definition has no Flowers unless it has the block). */
export const DEFAULT_FLOWERS: FlowersDefinition = {
  type: 'blossom',
  count: 2,
  size: 0.05,
  sizeVariation: 0.2,
};

/** Defaults for the fields of a `tree.crownOutline` block (a Tree has no Crown Outline unless it has the block): a round dome. */
export const DEFAULT_CROWN_OUTLINE: CrownOutlineDefinition = {
  height: 7,
  radius: 3.5,
  profile: [
    { t: 0.2, value: 0 },
    { t: 0.3, value: 0.8 },
    { t: 0.45, value: 1 },
    { t: 0.7, value: 0.85 },
    { t: 0.9, value: 0.45 },
    { t: 1, value: 0 },
  ],
  strength: 1,
};

/** Defaults for the fields of a `tree.roots` block (a Tree has no Roots unless it has the block). */
export const DEFAULT_ROOTS: RootsDefinition = {
  count: 5,
  length: 0.25,
  lengthVariation: 0.3,
  radius: 0.35,
  angle: 12,
  bend: 0.3,
};

/** Defaults for the fields of a `materials.bark.groundTint` block (no Ground Tint unless it has the block). */
export const DEFAULT_GROUND_TINT: GroundTintDefinition = {
  color: '#3f4a2a',
  height: 0.5,
  strength: 0.6,
};

/** Defaults for the fields of a partial `materials.leaf.translucency` block (no Leaf Translucency unless it has the block). */
export const DEFAULT_TRANSLUCENCY: TranslucencyDefinition = {
  strength: 0.5,
  edge: 0.5,
  ambient: 0.3,
};

/** Defaults for the fields of a partial `materials.occlusion` block (no Structural Occlusion unless it has the block). */
export const DEFAULT_OCCLUSION: OcclusionDefinition = {
  strength: 0.7,
};

/** Defaults for the fields of a partial `materials.innerGlow` block (no Inner Glow unless it has the block). */
export const DEFAULT_INNER_GLOW: InnerGlowDefinition = {
  leaf: 1,
  veins: 1,
};

/** Fruit amount when the Season Profile has no `fruit` track: all Fruit at full size all year. */
export const DEFAULT_FRUIT_AMOUNT: Keyframe<number>[] = [{ t: 0, value: 1 }];

/** Fruit colour when the Season Profile has no `fruitColor` track. */
export const DEFAULT_FRUIT_COLOR: Keyframe<HexColor>[] = [{ t: 0, value: '#b8322a' }];

/** Flower amount when the Season Profile has no `flowers` track: every Flower open all year. */
export const DEFAULT_FLOWER_AMOUNT: Keyframe<number>[] = [{ t: 0, value: 1 }];

/** Flower colour when the Season Profile has no `flowerColor` track (and the Flowers have no Flower Palettes). */
export const DEFAULT_FLOWER_COLOR: Keyframe<HexColor>[] = [{ t: 0, value: '#f7c6d9' }];

/**
 * The documented defaults: a small broadleaf tree with two branching levels.
 * Anything a Definition leaves out is taken from here (the Habit Block of Habit Tree from its `tree`).
 */
export const DEFAULT_DEFINITION: TreeDefinition = {
  schemaVersion: CURRENT_SCHEMA_VERSION,
  name: '',
  habit: 'tree',
  tree: {
    trunk: {
      length: 4,
      radius: 0.25,
      taper: 0.4,
      sides: 8,
      sections: 8,
      lengthVariation: 0.15,
      bend: 0.08,
    },
    branches: [
      { ...DEFAULT_BRANCH_LEVEL },
      { ...DEFAULT_BRANCH_LEVEL, count: 4, start: 0.2, angle: 40, length: 0.45, sides: 4, sections: 3 },
    ],
    sculpts: [],
  },
  leaves: {
    count: 8,
    shape: 'card',
    size: 0.25,
    sizeVariation: 0.2,
    start: 0.3,
    angle: 40,
  },
  materials: {
    shading: 'standard',
    bark: { color: '#6b4a2b', roughness: 0.9, map: null, normalMap: null },
    leaf: { roughness: 0.7, map: null, alphaTest: 0.5 },
  },
  season: {
    // Deciduous: fresh green in spring, deep green in summer, autumn colours, bare in winter.
    leafColor: [
      { t: 0, value: '#8bc34a' },
      { t: 0.25, value: '#3e7d2b' },
      { t: 0.5, value: '#3e7d2b' },
      { t: 0.62, value: '#d8892b' },
      { t: 0.72, value: '#a0401f' },
    ],
    leafCoverage: [
      { t: 0, value: 0.3 },
      { t: 0.1, value: 1 },
      { t: 0.62, value: 1 },
      { t: 0.75, value: 0 },
      { t: 0.97, value: 0 },
      { t: 1, value: 0.3 },
    ],
  },
  wind: { trunk: 0.2, branches: 0.5, leaves: 0.8, frequency: 1 },
  variation: { color: 0.1, growth: 0.1, season: 0.05 },
};

/** The documented defaults of a Twiner's `climber.twining`: a stem Twiner like Chinese Wisteria. */
export const DEFAULT_TWINING: TwiningDefinition = {
  type: 'stem',
  hand: 'anticlockwise',
  pitch: 0.3,
  maxSupport: 0.2,
};

/** The documented defaults of a `climber` Habit Block: a clinging, ivy-like Climber. */
export const DEFAULT_CLIMBER_BLOCK: ClimberBlock = {
  climbs: 'cling',
  reach: [3, 4],
  leaders: 3,
  sideSpacing: 0.3,
  density: 0.6,
  hang: 0.4,
  leaderLag: 0.3,
  climbingTendency: 0.7,
  leafLift: 15,
  leafSpacing: 0.08,
  adultFrom: 0.6,
  radius: 0.012,
  sides: 5,
  sculpts: [],
};

/**
 * The documented defaults of a Climber Definition: an evergreen clinger. Anything a Climber Definition
 * leaves out is taken from here (its `climber` Habit Block from {@link DEFAULT_CLIMBER_BLOCK}).
 */
export const DEFAULT_CLIMBER_DEFINITION: ClimberDefinition = {
  schemaVersion: CURRENT_SCHEMA_VERSION,
  name: '',
  habit: 'climber',
  climber: DEFAULT_CLIMBER_BLOCK,
  leaves: {
    count: 1,
    shape: 'card',
    size: 0.07,
    sizeVariation: 0.25,
    start: 0,
    angle: 60,
  },
  materials: {
    shading: 'standard',
    bark: { color: '#5a4a35', roughness: 0.9, map: null, normalMap: null },
    leaf: { roughness: 0.5, map: null, alphaTest: 0.5 },
  },
  season: {
    // Evergreen: dark green all year, lighter fresh growth in spring.
    leafColor: [
      { t: 0, value: '#2f5a22' },
      { t: 0.15, value: '#4f7d32' },
      { t: 0.3, value: '#2f5a22' },
    ],
    leafCoverage: [{ t: 0, value: 1 }],
  },
  wind: { trunk: 0, branches: 0.6, leaves: 0.7, frequency: 1 },
  variation: { color: 0.1, growth: 0.1, season: 0.05 },
};

/**
 * The documented defaults of a Shrub: a rounded, deciduous clump about 1.2 m high of thin arching Stems
 * with one branch level. Anything a Shrub Definition leaves out is taken from here (its `shrub` Habit Block
 * included); the look is the same as {@link DEFAULT_DEFINITION}'s.
 */
export const DEFAULT_SHRUB_DEFINITION: ShrubDefinition = {
  schemaVersion: CURRENT_SCHEMA_VERSION,
  name: '',
  habit: 'shrub',
  shrub: {
    stems: {
      count: [8, 14],
      length: 1.2,
      lengthVariation: 0.2,
      radius: 0.012,
      taper: 0.4,
      sides: 5,
      sections: 6,
      bend: 0.1,
      clumpRadius: 0.15,
      fan: 45,
      arch: 0.3,
    },
    branches: [{ ...DEFAULT_BRANCH_LEVEL, count: 4, start: 0.3, angle: 40, length: 0.35, radius: 0.7, sides: 4, sections: 3 }],
    sculpts: [],
  },
  leaves: { ...DEFAULT_DEFINITION.leaves, count: 6, size: 0.08 },
  materials: DEFAULT_DEFINITION.materials,
  season: DEFAULT_DEFINITION.season,
  wind: { trunk: 0.1, branches: 0.6, leaves: 0.8, frequency: 1.2 },
  variation: DEFAULT_DEFINITION.variation,
};
