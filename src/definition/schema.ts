import {
  DEFAULT_BRANCH_LEVEL,
  DEFAULT_CLIMBER_DEFINITION,
  DEFAULT_TWINING,
  DEFAULT_DEFINITION,
  DEFAULT_SHRUB_DEFINITION,
  DEFAULT_FLOWERS,
  DEFAULT_FRUIT,
  DEFAULT_GROUND_TINT,
  DEFAULT_INNER_GLOW,
  DEFAULT_OCCLUSION,
  DEFAULT_CROWN_OUTLINE,
  DEFAULT_ROOTS,
  DEFAULT_TRANSLUCENCY,
} from './defaults';
import {
  BARK_TYPES,
  CLIMBING_WAYS,
  FLOWER_TYPES,
  FRUIT_TYPES,
  CURRENT_SCHEMA_VERSION,
  LEAF_TYPES,
  SPINS,
  MAX_SWEEPS,
  TWIST_STYLES,
  MAX_BRANCH_LEVELS,
  MAX_TIP_BRANCHES,
  MAX_INNER_GLOW,
  SHADINGS,
  TWINING_HANDS,
  TWINING_TYPES,
  type BarkMaterialDefinition,
  type BranchLevelDefinition,
  type ClimberBlock,
  type CrownOutlineDefinition,
  type ClimberCutSculpt,
  type ClimberLeavesSculpt,
  type ClimberMoveSculpt,
  type ClimberSculpt,
  type TwiningDefinition,
  type CutSculpt,
  type FlowerPalette,
  type FlowersDefinition,
  type FruitDefinition,
  type GroundTintDefinition,
  type InnerGlowDefinition,
  type LeafMaterialDefinition,
  type LeafPalette,
  type MaterialsDefinition,
  type OcclusionDefinition,
  type RootsDefinition,
  type TranslucencyDefinition,
  type SweepSettings,
  type TwistSettings,
  type SeasonProfileDefinition,
  type Keyframe,
  type LeavesDefinition,
  type LeavesSculpt,
  type MoveSculpt,
  type TreeSculpt,
  type TreeBlock,
  type ShrubBlock,
  type StemsDefinition,
  type Habit,
  HABITS,
  type PlantDefinition,
  type PlantLook,
  type TrunkDefinition,
} from './types';

/** Thrown for an invalid Plant Definition; `field` is the path of the bad field, e.g. `tree.branches[1].angle`. */
export class DefinitionError extends Error {
  readonly field: string;
  constructor(field: string, message: string) {
    super(`Invalid Plant Definition: ${field} ${message}`);
    this.name = 'DefinitionError';
    this.field = field;
  }
}

/**
 * A schema node: validates `value` at `path`, filling it from `fallback` (the default)
 * when it is undefined, and returns a fresh, complete value. Throws DefinitionError.
 */
type Schema<T> = (value: unknown, fallback: T | undefined, path: string) => T;

const ROOT = '(root)';
const join = (path: string, key: string) => (path === ROOT ? key : `${path}.${key}`);
const show = (v: unknown) => (v === undefined ? 'undefined' : JSON.stringify(v));

export function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Leaf schema from a predicate; `undefined` takes the fallback, or is reported missing. */
function leaf<T>(expected: string, ok: (v: unknown) => boolean): Schema<T> {
  return (value, fallback, path) => {
    const v = value === undefined ? fallback : value;
    if (v === undefined) throw new DefinitionError(path, 'is missing');
    if (!ok(v)) throw new DefinitionError(path, `must be ${expected}, got ${show(v)}`);
    return (Array.isArray(v) ? [...v] : v) as T;
  };
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const range = (min: number, max: number) => leaf<number>(`a number from ${min} to ${max}`, (v) => isNum(v) && v >= min && v <= max);
const unit = range(0, 1);
const nonNegative = leaf<number>('a number >= 0', (v) => isNum(v) && v >= 0);
const positive = leaf<number>('a number > 0', (v) => isNum(v) && v > 0);
const finite = leaf<number>('a finite number', isNum);
const intAtLeast = (min: number) => leaf<number>(`an integer >= ${min}`, (v) => Number.isInteger(v) && (v as number) >= min);
const intRange = (min: number, max: number) =>
  leaf<number>(`an integer from ${min} to ${max}`, (v) => Number.isInteger(v) && (v as number) >= min && (v as number) <= max);
/** Faces around a Fruit or a Root (its polygon detail). */
const partSides = intRange(3, 16);
const hexColor = leaf<string>('a colour like "#6b4a2b"', (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v));
const text = leaf<string>('a string', (v) => typeof v === 'string');
const bool = leaf<boolean>('true or false', (v) => typeof v === 'boolean');
const url = leaf<string | null>('a URL string or null', (v) => v === null || (typeof v === 'string' && v.length > 0));
const vec3 = leaf<[number, number, number]>('[x, y, z] numbers', (v) => Array.isArray(v) && v.length === 3 && v.every(isNum));
const oneOf = <T extends string>(...values: T[]) =>
  leaf<T>(`one of ${values.map((x) => `"${x}"`).join(', ')}`, (v) => values.includes(v as T));
const literal = <T>(expected: T) => leaf<T>(String(expected), (v) => v === expected);

/** An optional field: absent (undefined) stays absent, anything else must match `schema`. */
function optional<T>(schema: Schema<T>): Schema<T | undefined> {
  return (value, fallback, path) => (value === undefined && fallback === undefined ? undefined : schema(value, fallback, path));
}

/** An optional block: absent stays absent; a given (possibly partial) block is filled from `defaults`. */
function optionalBlock<T>(schema: Schema<T>, defaults: T): Schema<T | undefined> {
  return (value, fallback, path) => (value === undefined && fallback === undefined ? undefined : schema(value, fallback ?? defaults, path));
}

/** Object with exactly these fields; unknown fields are rejected (catches typos). */
function obj<T>(fields: { [K in keyof T]-?: Schema<T[K]> }): Schema<T> {
  return (value, fallback, path) => {
    if (value === undefined && fallback === undefined) throw new DefinitionError(path, 'is missing');
    const given = value === undefined ? {} : value;
    if (!isObject(given)) throw new DefinitionError(path, `must be an object, got ${show(given)}`);
    for (const key of Object.keys(given)) {
      if (!(key in fields)) throw new DefinitionError(join(path, key), 'is not a known field');
    }
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(fields) as (keyof T & string)[]) {
      const field = fields[key](given[key], fallback?.[key], join(path, key));
      // Optional fields (see `optional`) that are absent stay absent.
      if (field !== undefined) out[key] = field;
    }
    return out as T;
  };
}

/** Array; a missing array takes the fallback array, each item is filled from `itemFallback`. */
function arr<T>(item: Schema<T>, opts: { min?: number; max?: number; itemFallback?: T } = {}): Schema<T[]> {
  const { min = 0, max = Infinity, itemFallback } = opts;
  return (value, fallback, path) => {
    const v = value === undefined ? fallback : value;
    if (v === undefined) throw new DefinitionError(path, 'is missing');
    if (!Array.isArray(v)) throw new DefinitionError(path, `must be an array, got ${show(v)}`);
    if (v.length < min) throw new DefinitionError(path, `must have at least ${min} entries`);
    if (v.length > max) throw new DefinitionError(path, `must have at most ${max} entries`);
    return v.map((x, i) => item(x, itemFallback, `${path}[${i}]`));
  };
}

/** Adds a cross-field check; `check` returns [field, problem] or null. */
function refine<T>(schema: Schema<T>, check: (v: T) => [string, string] | null): Schema<T> {
  return (value, fallback, path) => {
    const v = schema(value, fallback, path);
    const problem = check(v);
    if (problem) throw new DefinitionError(join(path, problem[0]), problem[1]);
    return v;
  };
}

/** Union discriminated by `key`. */
function tagged<T>(key: string, variants: Record<string, Schema<T>>): Schema<T> {
  const names = Object.keys(variants);
  return (value, fallback, path) => {
    if (!isObject(value)) throw new DefinitionError(path, `must be an object, got ${show(value)}`);
    const variant = variants[value[key] as string];
    if (!variant) {
      throw new DefinitionError(join(path, key), `must be one of ${names.map((n) => `"${n}"`).join(', ')}, got ${show(value[key])}`);
    }
    return variant(value, fallback, path);
  };
}

/** Keyframe track: at least one key, `t` in 0..1 and non-decreasing. */
function track<V>(value: Schema<V>): Schema<Keyframe<V>[]> {
  const keys = arr(obj<Keyframe<V>>({ t: unit, value }), { min: 1 });
  return (v, fallback, path) => {
    const out = keys(v, fallback, path);
    for (let i = 1; i < out.length; i++) {
      if (out[i]!.t < out[i - 1]!.t) {
        throw new DefinitionError(`${path}[${i}].t`, `must be >= the previous keyframe's t (${out[i - 1]!.t}), got ${out[i]!.t}`);
      }
    }
    return out;
  };
}

/** The Twist fields shared by branch levels and the trunk (TwistSettings). */
const twistFields: { [K in keyof TwistSettings]-?: Schema<TwistSettings[K]> } = {
  twist: optional(unit),
  twists: optional(intRange(1, 8)),
  twistStyle: optional(oneOf(...TWIST_STYLES)),
  spin: optional(oneOf(...SPINS)),
  twistCurve: optional(unit),
};

/** The Sweep fields shared by branch levels and the trunk (SweepSettings). */
const sweepFields: { [K in keyof SweepSettings]-?: Schema<SweepSettings[K]> } = {
  sweep: optional(unit),
  sweeps: optional(intRange(1, MAX_SWEEPS)),
};

const branchLevel = refine(
  obj<BranchLevelDefinition>({
    count: intAtLeast(0),
    tipBranches: optional(intRange(0, MAX_TIP_BRANCHES)),
    start: unit,
    end: unit,
    angle: range(0, 180),
    angleVariation: unit,
    spiral: range(0, 360),
    length: positive,
    lengthVariation: unit,
    radius: unit,
    taper: unit,
    sides: intAtLeast(3),
    sections: intAtLeast(1),
    bend: unit,
    gravity: range(-1, 1),
    ...twistFields,
    followTwist: optional(bool),
    ...sweepFields,
    lengthProfile: optional(track(nonNegative)),
    angleProfile: optional(track(nonNegative)),
  }),
  (b) => (b.end < b.start ? ['end', `must be >= start (${b.start}), got ${b.end}`] : null),
);

const branchPath = leaf<string>('a branch path like "0", "1" or "0.3.1"', (v) => typeof v === 'string' && /^\d+(\.\d+)*$/.test(v));
const treeSculpt = tagged<TreeSculpt>('action', {
  cut: obj<CutSculpt>({ action: literal('cut'), seed: finite, path: branchPath }) as Schema<TreeSculpt>,
  move: obj<MoveSculpt>({ action: literal('move'), seed: finite, path: branchPath, rotation: vec3, scale: positive }) as Schema<TreeSculpt>,
  leaves: obj<LeavesSculpt>({ action: literal('leaves'), seed: finite, path: branchPath, coverage: unit }) as Schema<TreeSculpt>,
});

const strandId = leaf<string>('a Strand id like "0" (a Leader) or "0.12" (a Side Strand)', (v) => typeof v === 'string' && /^\d+(\.\d+)?$/.test(v));
const climberSculpt = tagged<ClimberSculpt>('action', {
  cut: obj<ClimberCutSculpt>({ action: literal('cut'), seed: finite, strand: strandId, distance: nonNegative }) as Schema<ClimberSculpt>,
  leaves: obj<ClimberLeavesSculpt>({ action: literal('leaves'), seed: finite, strand: strandId, distance: nonNegative, coverage: unit }) as Schema<ClimberSculpt>,
  move: obj<ClimberMoveSculpt>({ action: literal('move'), seed: finite, strand: strandId, distance: nonNegative, rotation: vec3, scale: positive }) as Schema<ClimberSculpt>,
});

/** The `tree` Habit Block (ADR 0035): a trunk, branch levels, optional Roots and the Sculpts on them. */
const treeBlockFields: { [K in keyof TreeBlock]-?: Schema<TreeBlock[K]> } = {
  trunk: obj<TrunkDefinition>({
    length: positive,
    radius: positive,
    taper: unit,
    sides: intAtLeast(3),
    sections: intAtLeast(1),
    lengthVariation: unit,
    bend: unit,
    stems: optional(intAtLeast(1)),
    spread: optional(range(0, 90)),
    gravity: optional(range(-1, 1)),
    ...twistFields,
    flare: optional(unit),
    flareSections: optional(intAtLeast(1)),
    ...sweepFields,
  }),
  branches: arr(branchLevel, { max: MAX_BRANCH_LEVELS, itemFallback: DEFAULT_BRANCH_LEVEL }),
  crownOutline: optionalBlock<CrownOutlineDefinition>(
    obj<CrownOutlineDefinition>({ height: positive, radius: positive, profile: track(nonNegative), strength: unit }),
    DEFAULT_CROWN_OUTLINE,
  ),
  roots: optionalBlock<RootsDefinition>(
    obj<RootsDefinition>({
      count: intRange(0, 12),
      length: unit,
      lengthVariation: unit,
      radius: unit,
      angle: range(0, 60),
      bend: unit,
      sides: optional(partSides),
      sections: optional(intAtLeast(1)),
    }),
    DEFAULT_ROOTS,
  ),
  sculpts: arr(treeSculpt),
};

/** The `climber` Habit Block (ADR 0024, ADR 0029): how its Strands grow over a Host. */
const climberBlockFields: { [K in keyof ClimberBlock]-?: Schema<ClimberBlock[K]> } = {
  climbs: oneOf(...CLIMBING_WAYS),
  twining: optionalBlock<TwiningDefinition>(
    obj<TwiningDefinition>({ type: oneOf(...TWINING_TYPES), hand: oneOf(...TWINING_HANDS), pitch: positive, maxSupport: positive }),
    DEFAULT_TWINING,
  ),
  reach: refine(
    leaf<[number, number]>('[min, max] numbers > 0', (v) => Array.isArray(v) && v.length === 2 && v.every((x) => isNum(x) && x > 0)),
    ([min, max]) => (max < min ? ['1', `must be >= the minimum Reach (${min}), got ${max}`] : null),
  ),
  leaders: intRange(1, 16),
  sideSpacing: positive,
  density: unit,
  hang: unit,
  leaderLag: range(0, 0.9),
  climbingTendency: unit,
  leafLift: range(0, 90),
  leafSpacing: positive,
  adultFrom: unit,
  radius: positive,
  sides: intAtLeast(3),
  sections: optional(positive),
  ...twistFields,
  // On a Strand Twists count per metre, not only whole numbers.
  twists: optional(range(0.25, 16)),
  sculpts: arr(climberSculpt),
};

/**
 * The whole `climber` Habit Block: its Twining fields are for Twiners only, so a Twiner without them gets
 * {@link DEFAULT_TWINING} and any other Climber with them is refused.
 */
const climberBlock: Schema<ClimberBlock> = (value, fallback, path) => {
  const block = obj<ClimberBlock>(climberBlockFields)(value, fallback, path);
  if (block.climbs === 'twine') block.twining ??= { ...DEFAULT_TWINING };
  else if (block.twining) throw new DefinitionError(join(path, 'twining'), `is for Twiners only (climbs "twine"), but this Climber climbs "${block.climbs}"`);
  return block;
};

/** Stem count range `[min, max]`: integers, 1 <= min <= max. */
const countRange = refine(
  leaf<[number, number]>('[min, max] integers >= 1', (v) => Array.isArray(v) && v.length === 2 && v.every((x) => Number.isInteger(x) && x >= 1)),
  ([min, max]) => (max < min ? ['1', `must be >= the minimum (${min}), got ${max}`] : null),
);

/** The `shrub` Habit Block (ADR 0027): a clump of Stems, the Tree's branch levels on them and the Sculpts on it. */
const shrubBlockFields: { [K in keyof ShrubBlock]-?: Schema<ShrubBlock[K]> } = {
  stems: obj<StemsDefinition>({
    count: countRange,
    length: positive,
    lengthVariation: unit,
    radius: positive,
    taper: unit,
    sides: intAtLeast(3),
    sections: intAtLeast(1),
    bend: unit,
    clumpRadius: nonNegative,
    fan: range(0, 90),
    arch: unit,
    lengthProfile: optional(track(nonNegative)),
    angleProfile: optional(track(nonNegative)),
    ...twistFields,
  }),
  branches: arr(branchLevel, { max: MAX_BRANCH_LEVELS, itemFallback: DEFAULT_BRANCH_LEVEL }),
  sculpts: arr(treeSculpt),
};

type LookKey = Exclude<keyof PlantLook, 'schemaVersion'>;
/** What a Plant Definition says about itself (it comes first, before the Habit Block). */
const aboutFields = {
  name: text,
  species: optional(text),
  scientificName: optional(text),
  description: optional(text),
} satisfies { [K in LookKey]?: Schema<PlantLook[K]> };
/** The look every Habit shares: with {@link aboutFields}, the fields of a Plant Definition outside its Habit Block. Mirrors PlantLook in types.ts. */
const lookFields: { [K in Exclude<LookKey, keyof typeof aboutFields>]-?: Schema<PlantLook[K]> } = {
  leaves: obj<LeavesDefinition>({
    type: optional(oneOf(...LEAF_TYPES)),
    count: intAtLeast(0),
    shape: oneOf('card', 'clump', 'needle', 'puff', 'mass'),
    size: positive,
    sizeVariation: unit,
    start: unit,
    angle: range(0, 180),
    masses: optional(intAtLeast(1)),
    massLayering: optional(positive),
    growthStart: optional(unit),
  }),
  flowers: optionalBlock<FlowersDefinition>(
    obj<FlowersDefinition>({
      type: oneOf(...FLOWER_TYPES),
      count: nonNegative,
      size: positive,
      sizeVariation: unit,
      floweringGrowth: optional(unit),
      palettes: optional(arr(obj<FlowerPalette>({ flowerColor: track(hexColor) }), { min: 1 })),
      coarse: optional(bool),
    }),
    DEFAULT_FLOWERS,
  ),
  fruit: optionalBlock<FruitDefinition>(
    obj<FruitDefinition>({
      type: oneOf(...FRUIT_TYPES),
      count: nonNegative,
      size: positive,
      sizeVariation: unit,
      hang: unit,
      sides: optional(partSides),
    }),
    DEFAULT_FRUIT,
  ),
  materials: obj<MaterialsDefinition>({
    shading: oneOf(...SHADINGS),
    bark: obj<BarkMaterialDefinition>({
      type: optional(oneOf(...BARK_TYPES)),
      color: hexColor,
      roughness: unit,
      map: url,
      normalMap: url,
      groundTint: optionalBlock<GroundTintDefinition>(
        obj<GroundTintDefinition>({ color: hexColor, height: positive, strength: unit }),
        DEFAULT_GROUND_TINT,
      ),
    }),
    leaf: obj<LeafMaterialDefinition>({
      roughness: unit,
      map: url,
      alphaTest: unit,
      // Material Features (ADR 0008): optional, absent = off.
      crownNormals: optional(unit),
      boughShading: optional(unit),
      translucency: optionalBlock<TranslucencyDefinition>(
        obj<TranslucencyDefinition>({ strength: unit, edge: unit, ambient: unit }),
        DEFAULT_TRANSLUCENCY,
      ),
    }),
    occlusion: optionalBlock<OcclusionDefinition>(obj<OcclusionDefinition>({ strength: unit }), DEFAULT_OCCLUSION),
    // Inner Glow: optional, absent = none; drawn by the enchanted shading only.
    innerGlow: optionalBlock<InnerGlowDefinition>(obj<InnerGlowDefinition>({ leaf: range(0, MAX_INNER_GLOW), veins: range(0, MAX_INNER_GLOW) }), DEFAULT_INNER_GLOW),
  }),
  season: obj<SeasonProfileDefinition>({
    leafColor: track(hexColor),
    leafCoverage: track(unit),
    flowers: optional(track(unit)),
    flowerColor: optional(track(hexColor)),
    fruit: optional(track(unit)),
    fruitColor: optional(track(hexColor)),
    leafPalettes: optional(arr(obj<LeafPalette>({ leafColor: track(hexColor), accent: hexColor }), { min: 1 })),
  }),
  wind: obj({ trunk: unit, branches: unit, leaves: unit, frequency: positive }),
  variation: obj({ color: unit, growth: unit, season: unit }),
};


/**
 * Each Habit's Habit Block: its fields (so a field left at the top level can be named) and the defaults
 * of a whole Definition of that Habit. A new Habit adds its entry here and its name to HABITS.
 */
const HABIT_BLOCKS: {
  [H in Habit]: { fields: Record<string, Schema<unknown>>; defaults: Extract<PlantDefinition, { habit: H }>; block?: Schema<unknown> };
} = {
  tree: { fields: treeBlockFields as Record<string, Schema<unknown>>, defaults: DEFAULT_DEFINITION },
  climber: { fields: climberBlockFields as Record<string, Schema<unknown>>, defaults: DEFAULT_CLIMBER_DEFINITION, block: climberBlock as Schema<unknown> },
  shrub: { fields: shrubBlockFields as Record<string, Schema<unknown>>, defaults: DEFAULT_SHRUB_DEFINITION },
};
/** Habit Block names of Habits still to come (ADR 0035), refused with a clear message instead of "not a known field" (none now). */
const RESERVED_BLOCKS: string[] = [];

/**
 * The whole Plant Definition schema (current version): the shared look plus exactly the one Habit Block named
 * after `habit`. A missing, extra or mismatched Habit Block is refused, and so is a shape field outside its block.
 */
const plantDefinition: Schema<PlantDefinition> = (value, _fallback, path) => {
  if (!isObject(value)) throw new DefinitionError(path, `must be an object, got ${show(value)}`);
  const habit = oneOf(...HABITS)(value.habit, undefined, join(path, 'habit'));
  const { fields, defaults, block } = HABIT_BLOCKS[habit];
  for (const name of [...HABITS, ...RESERVED_BLOCKS]) {
    if (name !== habit && value[name] !== undefined) {
      throw new DefinitionError(join(path, name), `is a Habit Block, but this Plant's Habit is "${habit}"`);
    }
  }
  if (value[habit] === undefined) {
    throw new DefinitionError(join(path, habit), `is missing: a Plant of Habit "${habit}" needs its ${habit} Habit Block`);
  }
  for (const key of Object.keys(value)) {
    if (Object.hasOwn(fields, key) && !Object.hasOwn(aboutFields, key) && !Object.hasOwn(lookFields, key)) throw new DefinitionError(join(path, key), `belongs in the ${habit} Habit Block (${habit}.${key})`);
  }
  const definition = obj<Record<string, unknown>>({
    schemaVersion: literal(CURRENT_SCHEMA_VERSION),
    habit: literal(habit),
    ...aboutFields,
    [habit]: block ?? obj(fields),
    ...lookFields,
  } as { [key: string]: Schema<unknown> });
  return definition(value, defaults as unknown as Record<string, unknown>, path) as unknown as PlantDefinition;
};

/**
 * Validates a raw current-version Definition and fills every missing field from
 * {@link DEFAULT_DEFINITION}. Returns a fresh object (never aliases input or defaults).
 */
export function validateDefinition(raw: Record<string, unknown>): PlantDefinition {
  return plantDefinition(raw, undefined, ROOT);
}
