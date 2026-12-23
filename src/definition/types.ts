/**
 * Plant Definition schema (see GLOSSARY.md). Plain JSON: it is what the Tree Editor exports
 * and what `createPlant` consumes. Every field is documented with its unit and allowed range;
 * the runtime rules live in `schema.ts` and the defaults in `defaults.ts`.
 *
 * Conventions: lengths in metres (scene units), angles in degrees, colours as `#rrggbb`,
 * "fraction" fields are 0..1. Fields named `*Variation` are Seed ranges: the Seed picks a
 * value within ± that fraction of the base value.
 */

/**
 * Current Schema Version of Plant Definitions. Bump it, and add a migration in `migrations.ts`,
 * whenever the format changes or a generator change would alter existing Plants (ADR 0003, ADR 0035).
 */
export const CURRENT_SCHEMA_VERSION = 4;

/** Habit (GLOSSARY.md): the growth form of a Plant, which decides its Habit Block and skeleton builder. */
export type Habit = 'tree' | 'climber' | 'shrub';
/** Every Habit this version of the library grows. */
export const HABITS: readonly Habit[] = ['tree', 'climber', 'shrub'];

/** `#rrggbb` colour string. */
export type HexColor = string;

/** [x, y, z] */
export type Vec3Tuple = [number, number, number];

/**
 * Form: a label that groups trees (a Style's `broadleaf` / `conifer` Definition). It never
 * changes geometry and is not part of the Tree Definition; a crown's shape comes from its
 * Crown Shape curves (ADR 0004).
 */
export type TreeForm = 'broadleaf' | 'conifer';

/** Twist Style (GLOSSARY.md): the kind of Twist a branch level or trunk makes. */
export type TwistStyle = 'snake' | 'corkscrew';
/** All Twist Styles. */
export const TWIST_STYLES: readonly TwistStyle[] = ['snake', 'corkscrew'];

/** Spin (GLOSSARY.md): which way round a Corkscrew turns; 'random' lets the Seed pick per branch or Stem. */
export type Spin = 'random' | 'clockwise' | 'counterclockwise';
/** All Spins. */
export const SPINS: readonly Spin[] = ['random', 'clockwise', 'counterclockwise'];

/**
 * The Twist of a branch level or the trunk (GLOSSARY.md): each branch or Stem follows a smooth
 * path, snaking or corkscrewing. All fields are optional; with Twist absent or 0 nothing changes.
 */
export interface TwistSettings {
  /**
   * Twist (0..1): how far each branch or Stem swings away from its course; 1 ≈ 45°. A Snake swings
   * out and back at every turn, the Seed picking each turn's direction around it; a Corkscrew leans
   * off its course by that much all along while it spirals. With Twist > 0 it is built with
   * max(`sections`, 3 × `twists`) Sections, 6 × `twists` for a Corkscrew (ADR 0015, 0016). Absent = 0 (none).
   */
  twist?: number;
  /**
   * Twists (integer 1..8): how many times a twisted branch or Stem changes direction over its whole
   * length, whatever that length is: 1 = a single arc, 2 = an S, 3+ = snaking. A Corkscrew makes
   * this many full turns around its course. Absent = 2.
   */
  twists?: number;
  /** Twist Style: 'snake' (swings out and back onto its course) or 'corkscrew' (spirals around it). Absent = 'snake'. */
  twistStyle?: TwistStyle;
  /**
   * Spin of a Corkscrew: 'clockwise' or 'counterclockwise' seen from its base looking along it, or
   * 'random' (the Seed picks per branch or Stem). No effect on a Snake. Absent = 'random'.
   */
  spin?: Spin;
  /**
   * Twist Curve of a Corkscrew (0..1): how far its course itself turns, eased in and out, while it
   * spirals: up to Twist Curve × 180° over its whole length, to a side the Seed picks. 0 is a plain
   * corkscrew around a straight course, 1 turns the heading round (hooks). Adds no Sections; no effect
   * on a Snake. Absent = 0.
   */
  twistCurve?: number;
}

/**
 * The Sweep of a branch level or the trunk (GLOSSARY.md, ADR 0045): long, smooth curves, as on a bonsai. Unlike a
 * Twist it is part of a Species' shape in every Style. Bend, Gravity and Twist still apply. With Sweep absent or 0
 * nothing changes.
 */
export interface SweepSettings {
  /**
   * Sweep (0..1): how far each branch or Stem leans out of its course at the widest point of a curve; 1 = 70°. With
   * Sweep > 0 it gets the Sections its curves need: at least 5 on a branch and 8 on a Stem, 4 more per
   * further curve. Absent = 0 (none).
   */
  sweep?: number;
  /**
   * Sweeps (integer 1..4): how many curves it makes, each to about the other side, before it comes about halfway back:
   * 1 is one long curve out and halfway back, 2 or more wind like a snake. Absent = 1.
   */
  sweeps?: number;
}

/** Most Sweeps a branch or Stem can make. */
export const MAX_SWEEPS = 4;

/**
 * Trunk parameters (branch level 0). A twisted Stem (an olive or juniper) keeps its base in place and
 * starting upright; Trunk gravity and the Stem lean still apply on top of its Twist.
 */
export interface TrunkDefinition extends TwistSettings, SweepSettings {
  /** Trunk length at full Growth, metres (> 0). */
  length: number;
  /** Radius at the base, metres (> 0). */
  radius: number;
  /** Tip radius as a fraction of the base radius (0 = point, 1 = cylinder). */
  taper: number;
  /** Number of sides around the trunk (integer >= 3). */
  sides: number;
  /** Number of sections along the trunk (integer >= 1). */
  sections: number;
  /** Seed range: the Seed scales length by up to ± this fraction (0..1). */
  lengthVariation: number;
  /** Seed range: maximum sideways drift per section, as a fraction of the section length (0..1). */
  bend: number;
  /**
   * Number of Stems growing from the ground (integer >= 1). Each Stem is a full trunk with these
   * parameters and the full branch structure; Stem paths are "0", "1", "2", ... Absent = 1 (a single trunk).
   */
  stems?: number;
  /**
   * How far each Stem leans out from vertical, degrees (0..90). The Seed varies it per Stem
   * (± 30 %) and turns the ring of Stems. Absent = 0 (upright).
   */
  spread?: number;
  /**
   * Pull on the leader, the upper third of each Stem (−1..1): − makes it nod over (a hemlock's
   * drooping tip), + pulls a leaning Stem back up. The lower trunk is never bent. Absent = 0 (none).
   */
  gravity?: number;
  /**
   * Root Flare (0..1): how much each Stem widens towards the ground over the bottom of its length.
   * 1 makes the base ring 1.8 × the trunk radius. Geometry only (ADR 0007): branches, leaves, Fruit,
   * Growth, Wind and Sculpts never move. Absent = 0 (none).
   */
  flare?: number;
  /**
   * Number of extra sections the trunk sweep puts in the Root Flare (integer >= 1), set by the Style
   * like `sides` and `sections`: 2 in low-poly, 3 in the others. Unused without flare. Absent = 3.
   */
  flareSections?: number;
}

/**
 * One level of branching. `branches[0]` grows from the trunk, `branches[1]` from the
 * level-1 branches, and so on (at most {@link MAX_BRANCH_LEVELS} levels).
 */
export interface BranchLevelDefinition extends TwistSettings, SweepSettings {
  /** Side branches per parent branch (integer >= 0); the level's Tip Branches come on top of these. */
  count: number;
  /**
   * Tip Branches (GLOSSARY.md): how many of this level's branches grow from the very tip of each parent
   * (a Stem or a branch) instead of from its side, integer 0..{@link MAX_TIP_BRANCHES}. 0 leaves the
   * parent ending in a stump, 1 carries it on. They take the paths after the side branches
   * (`<parent>.<count>`, ...), so side branches never move (ADR 0003). Absent = 1 on every branch
   * level (ADR 0021); read it with {@link tipBranchesOf}.
   */
  tipBranches?: number;
  /** Where along the parent children start, as a fraction of the parent length (0..1). */
  start: number;
  /** Where along the parent children stop, as a fraction of the parent length (0..1, >= start). */
  end: number;
  /** Angle between parent and child direction, degrees (0..180). */
  angle: number;
  /** Seed range: ± this fraction of `angle` (0..1). */
  angleVariation: number;
  /** Rotation around the parent between successive children, degrees (0..360; 137.5 = golden angle). */
  spiral: number;
  /** Child length as a fraction of the parent's length (> 0). */
  length: number;
  /** Seed range: ± this fraction of `length` (0..1). */
  lengthVariation: number;
  /** Child base radius as a fraction of the parent's radius where it attaches (0..1). */
  radius: number;
  /** Tip radius as a fraction of the base radius (0..1). */
  taper: number;
  /** Number of sides around each branch (integer >= 3). */
  sides: number;
  /** Number of sections along each branch (integer >= 1). */
  sections: number;
  /** Seed range: maximum sideways drift per section, as a fraction of the section length (0..1). */
  bend: number;
  /** Upward (+) or downward (−) pull on the branch tip (−1..1). */
  gravity: number;
  /**
   * Crown Shape: multiplies `length` by the attach position on the parent (`t` 0 = base .. 1 = tip),
   * values >= 0. Linear between keyframes, holding the first/last value outside them. Absent = flat (1).
   * E.g. a cone: `[{ t: start, value: 1 }, { t: 1, value: 0.1 }]`.
   */
  lengthProfile?: Keyframe<number>[];
  /** Crown Shape: multiplies `angle` by the attach position on the parent, like `lengthProfile` (values >= 0; the angle stays <= 180). */
  angleProfile?: Keyframe<number>[];
  /**
   * Follow Twist (GLOSSARY.md): a Corkscrew branch on a Corkscrew parent (both with Twist > 0; the trunk
   * for the first level) takes the parent's Spin, starts its spiral where the parent's is at the attach
   * point and bends its Twist Curve to the parent's side; its own Twist, Twists and Twist Curve still
   * set the amounts. No effect in any other combination. Branch levels only. Absent = false.
   */
  followTwist?: boolean;
}

/** Maximum number of branching levels below the trunk. */
export const MAX_BRANCH_LEVELS = 4;

/** Most Tip Branches a branch level can grow on each parent. */
export const MAX_TIP_BRANCHES = 4;

/** The Tip Branches of a branch level whose `tipBranches` is absent, on every level (ADR 0021). */
const DEFAULT_TIP_BRANCHES = 1;

/** The Tip Branches of a branch `level`: its `tipBranches`, or when absent 1 on every level (ADR 0021). */
export function tipBranchesOf(level: Pick<BranchLevelDefinition, 'tipBranches'>): number {
  return level.tipBranches ?? DEFAULT_TIP_BRANCHES;
}

/**
 * How a leaf is drawn: a flat card, a faceted clump of foliage, a needle cluster, a puff
 * (a smooth round ball of foliage, for toon shading), or `mass`: the leaves are grouped into a few
 * Leaf Masses and each leaf is one alpha-cut spray card inside its mass, its normal bent to the mass
 * (painted shading, ADR 0014).
 */
export type LeafShape = 'card' | 'clump' | 'needle' | 'puff' | 'mass';

/**
 * Leaf Type: the kind of leaf a Species has. Each Style decides how to draw it (leaf shape,
 * count, size, texture); in a Tree Definition it is a label that never changes geometry by itself.
 */
export type LeafType = 'broad' | 'lobed' | 'palmate' | 'compound' | 'needle' | 'scale';
/** All Leaf Types. */
export const LEAF_TYPES: readonly LeafType[] = ['broad', 'lobed', 'palmate', 'compound', 'needle', 'scale'];

/**
 * Bark Type: the kind of bark surface a Species has. Each Style decides how to draw it (colour
 * only, or a texture); in a Tree Definition it is a label that never changes geometry by itself.
 */
export type BarkType = 'furrowed' | 'smooth' | 'papery' | 'fibrous' | 'plated';
/** All Bark Types. */
export const BARK_TYPES: readonly BarkType[] = ['furrowed', 'smooth', 'papery', 'fibrous', 'plated'];

/** Leaves, placed on the last branching level (or the trunk if there are no branches). */
export interface LeavesDefinition {
  /** Leaf Type the leaves were drawn from (set by `Style.apply`), so a Style can be re-applied. Optional. */
  type?: LeafType;
  /** Leaves per terminal branch (integer >= 0; 0 = no leaves). */
  count: number;
  /** Leaf shape. */
  shape: LeafShape;
  /** Leaf size (width and length of a card / clump diameter), metres (> 0). */
  size: number;
  /** Seed range: ± this fraction of `size` (0..1). */
  sizeVariation: number;
  /** Where along the terminal branch leaves start, as a fraction of its length (0..1). */
  start: number;
  /** Angle between branch and leaf, degrees (0..180). */
  angle: number;
  /**
   * Number of Leaf Masses the leaves are grouped into (integer >= 1), for `shape: 'mass'` only (other
   * shapes ignore it). Absent = {@link DEFAULT_LEAF_MASSES}.
   */
  masses?: number;
  /**
   * How much more height counts than width when the leaves are grouped into Leaf Masses (> 0), for
   * `shape: 'mass'` only. Above 1 the masses come out wide and flat, stacked in layers (conifer
   * crowns); absent = 1 (round masses).
   */
  massLayering?: number;
  /**
   * Leaf Start (GLOSSARY.md): the Growth (0..1) at which the tree's first leaves may begin to unfold;
   * from there the leaves fill out until they are full size at Growth 1 (ADR 0020). 1 = the leaves
   * appear only at Growth 1. Absent = {@link DEFAULT_LEAF_GROWTH_START}.
   */
  growthStart?: number;
}

/** Leaf Masses of a `shape: 'mass'` crown without `leaves.masses`. */
export const DEFAULT_LEAF_MASSES = 8;

/** Leaf Start of a Definition without `leaves.growthStart`. */
export const DEFAULT_LEAF_GROWTH_START = 0.1;

/**
 * Fruit Type: the kind of Fruit a Plant bears. `round` (apple, cherry, plum), `pear`, `nut` (a
 * spiky husk, e.g. chestnut), `cone` (conifer cones), `berry` (small, e.g. juniper), `pod` (a long,
 * flat, curved bean pod, bumpy where the seeds sit, e.g. wisteria; `size` is its length) or
 * `seedhead` (a small core with curling tails radiating out, e.g. clematis; it sits at its twig's
 * end and a low-poly Style draws it as a lumpy ball). All are solid geometry, no alpha cards.
 */
export type FruitType = 'round' | 'pear' | 'nut' | 'cone' | 'berry' | 'pod' | 'seedhead';

/** Every Fruit Type. */
export const FRUIT_TYPES: readonly FruitType[] = ['round', 'pear', 'nut', 'cone', 'berry', 'pod', 'seedhead'];

/**
 * Fruit (ADR 0006): its own tree part, grown on the outermost twigs (the trunk if there are no
 * branch levels) from its own random stream, drawn as small solid shapes in the `fruit` mesh.
 * Absent = no Fruit. Season comes from the Season Profile's `fruit` and `fruitColor` tracks.
 */
export interface FruitDefinition {
  /** Fruit Type (shape). */
  type: FruitType;
  /**
   * Fruit per outermost twig (>= 0). A fraction is a chance: 0.3 = one Fruit on about 30% of the
   * twigs, 1.5 = one on every twig and a second on about half (which twigs comes from the Seed).
   * On a Climber: Fruit per metre of adult Strand (past `climber.adultFrom`).
   */
  count: number;
  /** Fruit length (and about its diameter), metres (> 0). */
  size: number;
  /** Seed range: ± this fraction of `size` (0..1). */
  sizeVariation: number;
  /** How far the Fruit dangles below its twig (0 = sits on the twig pointing outward .. 1 = hangs straight down). */
  hang: number;
  /**
   * Polygon detail, set by the Style: faces around each Fruit (3..16). 5 or fewer also gives a coarse
   * profile (a few flat facets, low-poly). Absent = the Fruit Type's own smooth template.
   */
  sides?: number;
}

/**
 * Flower Type (GLOSSARY.md): the kind of Flower a Plant bears, which sets its pose. `blossom` (a flat
 * five-petalled flower, cherry or apple), `cup` (a bowl, a rose) and `umbel` (a dome of small florets, ivy)
 * face out or up; `raceme` (a long cluster, wisteria) hangs and swings like a pendulum in the Wind; `spike`
 * (an upright column, lavender) and `head` (a big ball, hydrangea) stand. Each Style decides how to draw it.
 */
export type FlowerType = 'blossom' | 'cup' | 'umbel' | 'raceme' | 'spike' | 'head';

/** Every Flower Type. */
export const FLOWER_TYPES: readonly FlowerType[] = ['blossom', 'cup', 'umbel', 'raceme', 'spike', 'head'];

/** Flowering Growth of a `flowers` block without `floweringGrowth`. */
export const DEFAULT_FLOWERING_GROWTH = 0.6;

/**
 * A Flower Palette (GLOSSARY.md): one alternative set of flower colours across Season. The Seed picks one
 * per Plant (see `pickFlowerPalette`), whose `flowerColor` then replaces the Season Profile's `flowerColor`.
 */
export interface FlowerPalette {
  /** Flower colour keyframes, as the Season Profile's `flowerColor`. */
  flowerColor: Keyframe<HexColor>[];
}

/**
 * Flowers (ADR 0026): their own plant part, grown on the fully grown outermost twigs (the trunk if there are
 * no branch levels) from their own random stream, drawn as small solid shapes in the `flowers` mesh.
 * Absent = no Flowers. Season comes from the Season Profile's `flowers` and `flowerColor` tracks.
 */
export interface FlowersDefinition {
  /** Flower Type (shape and pose). */
  type: FlowerType;
  /**
   * Flowers per outermost twig (>= 0). A fraction is a chance: 0.3 = one Flower on about 30% of the twigs,
   * 1.5 = one on every twig and a second on about half (which twigs comes from the Seed).
   * On a Climber: Flowers per metre of adult Strand (past `climber.adultFrom`).
   */
  count: number;
  /** Flower size (its diameter; the length of a raceme or spike), metres (> 0). */
  size: number;
  /** Seed range: ± this fraction of `size` (0..1). */
  sizeVariation: number;
  /**
   * Flowering Growth (GLOSSARY.md, 0..1): the Growth from which the Plant may carry Flowers, never before
   * their twig is fully grown. Absent = {@link DEFAULT_FLOWERING_GROWTH}.
   */
  floweringGrowth?: number;
  /**
   * Flower Palettes (at least one): the Seed picks one per Plant, whose `flowerColor` replaces the Season
   * Profile's `flowerColor`; the flower amount stays. Absent = every Plant blooms in `season.flowerColor`.
   */
  palettes?: FlowerPalette[];
  /**
   * Polygon detail, set by the Style per Flower Type: true = drawn coarse (one vertex per petal around, so no
   * petal dips, a third to half of the triangles; low-poly, and the painted Styles' racemes, spikes and heads).
   * Absent = full detail.
   */
  coarse?: boolean;
}

/**
 * Roots (ADR 0007): their own tree part, grown after the Sculpt pass from the Root Flare of every
 * remaining Stem, each from its own random stream, and drawn in the wood mesh after the branches.
 * They run outward and down, taper to a point below the ground, grow with the trunk and never sway.
 * They are not Sculptable. Absent = no Roots.
 */
export interface RootsDefinition {
  /** Roots per Stem (integer 0..12). */
  count: number;
  /** Root length as a fraction of its Stem's length (after Seed variation and Sculpts), 0..1. */
  length: number;
  /** Seed range: ± this fraction of `length` (0..1). */
  lengthVariation: number;
  /** Base radius as a fraction of the trunk's base radius (0..1). */
  radius: number;
  /** How steeply a Root dives, degrees below horizontal (0..60). Every Root still ends below the ground. */
  angle: number;
  /** Seed range: sideways wander per section (0..1). */
  bend: number;
  /** Polygon detail, set by the Style: sides around each Root (integer 3..16). Absent = derived from `trunk.sides`. */
  sides?: number;
  /** Polygon detail, set by the Style: sections along each Root (integer >= 1). Absent = 4. */
  sections?: number;
}

/**
 * Material shading model. Low-poly uses `flat`, stylized `toon`, realistic `standard`, painterly `painted`,
 * whimsical `whimsical`, enchanted `enchanted`, stylized painterly `stylized-painted` (drawn exactly like
 * `painted`; its own value so a Definition's Style can be told from its shading).
 */
export type Shading = (typeof SHADINGS)[number];

/** Every shading model the schema accepts (each Style draws with one of them). */
export const SHADINGS = ['standard', 'flat', 'toon', 'painted', 'whimsical', 'enchanted', 'stylized-painted'] as const;

/** Whether a shading model is drawn with the painted look (`painted` and `stylized-painted`). */
export const isPaintedShading = (shading: Shading): boolean => shading === 'painted' || shading === 'stylized-painted';

export interface BarkMaterialDefinition {
  /** Bark Type the bark was drawn from (set by `Style.apply`), so a Style can be re-applied. Optional. */
  type?: BarkType;
  /** Base bark colour. */
  color: HexColor;
  /** PBR roughness (0..1). */
  roughness: number;
  /** Colour texture URL (resolved against the app's texture base path), or null for none. */
  map: string | null;
  /** Normal map URL, or null for none. */
  normalMap: string | null;
  /** Ground Tint: a darker or mossy bark colour near the ground. Optional; absent = none. */
  groundTint?: GroundTintDefinition;
}

/**
 * Ground Tint: at and below the ground (tree-space height <= 0, measured on the grown tree) the
 * bark colour blends towards `color` by `strength`; the blend fades smoothly to nothing at `height`.
 */
export interface GroundTintDefinition {
  /** The colour the bark blends towards near the ground. */
  color: HexColor;
  /** Metres above the ground where the tint has faded out (> 0). */
  height: number;
  /** How far the bark blends towards `color` at the ground (0..1). */
  strength: number;
}

export interface LeafMaterialDefinition {
  /** PBR roughness (0..1). Leaf colour comes from the Season Profile. */
  roughness: number;
  /** Leaf card texture URL (alpha cut-out), or null for none. */
  map: string | null;
  /** Alpha cut-off for `map` (0..1). */
  alphaTest: number;
  /**
   * Crown Normals (a Material Feature, ADR 0008): how far each leaf's normal bends towards the
   * Crown Volume's normal, 0 (each leaf lit on its own) .. 1 (the crown lit as one shape). Absent or 0 = off.
   */
  crownNormals?: number;
  /**
   * Bough Shading (a Material Feature, ADR 0040): how strongly light and shade are painted onto the leaves
   * bough by bough, 0 .. 1, so the crown reads as separate masses. Written into the vertex colours when the
   * Plant is generated (no shader cost, not tunable live). No effect on a Climber or on painted Leaf Masses,
   * which paint their own depth. Absent or 0 = off.
   */
  boughShading?: number;
  /** Leaf Translucency (a Material Feature, ADR 0008). Absent = off. */
  translucency?: TranslucencyDefinition;
}

/**
 * Leaf Translucency: light shining through the leaves towards the viewer makes them glow in their
 * own (Season) colour, more at the thin edge of the crown. All plain numbers, 0..1.
 */
export interface TranslucencyDefinition {
  /** How strongly leaves with a direct light behind them glow (0..1). */
  strength: number;
  /** Extra glow at the thin edge of the Crown Volume (0 = the same everywhere .. 1 = only at the edge). */
  edge: number;
  /** The indirect (sky) part shining through the canopy, dimmed by occlusion (0..1). */
  ambient: number;
}

/** Structural Occlusion: ambient light darkened where the tree hides itself (wood, leaves and Fruit). */
export interface OcclusionDefinition {
  /** How far the baked occlusion darkens ambient and indirect light (0 = none .. 1 = fully). */
  strength: number;
}

/**
 * The Material Features (GLOSSARY, ADR 0008, ADR 0040), with the same shapes as in a Definition
 * (`materials.leaf.crownNormals`, `materials.leaf.boughShading`, `materials.leaf.translucency`, `materials.occlusion`). Absent = off.
 */
export interface MaterialFeatures {
  crownNormals?: number;
  /** Fixed when the Plant is generated: a new value needs a new Plant or Forest. */
  boughShading?: number;
  translucency?: TranslucencyDefinition;
  occlusion?: OcclusionDefinition;
}

/** The strongest Inner Glow a Definition (and `tree.innerGlow`) accepts, for leaves and bark veins alike. */
export const MAX_INNER_GLOW = 4;

/**
 * Inner Glow (GLOSSARY): light the tree gives off by itself, in its leaf colour (Season and Leaf Palette),
 * from its leaves (strongest at the thin edge of the Crown Volume) and from veins in its bark, slowly
 * pulsing. Only the `enchanted` shading draws it; the other shadings ignore it. Not a Material Feature
 * (ADR 0008): a Fantasy Style writes it. Plain numbers, 0 (none) .. {@link MAX_INNER_GLOW}; 1 is the Enchanted Style's own.
 */
export interface InnerGlowDefinition {
  /** How strongly the leaves glow (0..{@link MAX_INNER_GLOW}). */
  leaf: number;
  /** How strongly the bark veins glow (0..{@link MAX_INNER_GLOW}); the veins are the alpha of the enchanted bark map. */
  veins: number;
}

export interface MaterialsDefinition {
  shading: Shading;
  bark: BarkMaterialDefinition;
  leaf: LeafMaterialDefinition;
  /** Structural Occlusion (a Material Feature, ADR 0008). Absent = off. */
  occlusion?: OcclusionDefinition;
  /** Inner Glow (drawn by the `enchanted` shading only). Absent = none. */
  innerGlow?: InnerGlowDefinition;
}

/**
 * One keyframe of a track. In a Season Profile `t` is the Season (0 = first day of spring .. 1 = last
 * day of winter); in a Crown Shape curve it is the attach position on the parent branch (0 = base .. 1 = tip).
 */
export interface Keyframe<V> {
  t: number;
  value: V;
}

/**
 * How leaf colour, leaf coverage, Flowers and Fruit change across Season. Each track needs
 * at least one keyframe; keyframes are sorted by `t` (non-decreasing).
 */
export interface SeasonProfileDefinition {
  /** Leaf colour keyframes. */
  leafColor: Keyframe<HexColor>[];
  /** Leaf coverage keyframes (0 = bare .. 1 = full). */
  leafCoverage: Keyframe<number>[];
  /**
   * Flower amount keyframes (0 = none .. 1 = every Flower open at full size); each Flower opens while the
   * amount is above its own rank and drops when it falls below it, so Flowers open and drop in rank order.
   * A track that runs across the year's end needs keyframes at both ends; repeat bloom is several peaks.
   * Absent = 1 all year. Only used with `flowers`.
   */
  flowers?: Keyframe<number>[];
  /** Flower colour keyframes. Absent = a pale pink (`DEFAULT_FLOWER_COLOR`) all year. Only used with `flowers`. */
  flowerColor?: Keyframe<HexColor>[];
  /**
   * Fruit amount keyframes (0 = none .. 1 = all Fruit at full size); each Fruit shows while the amount
   * is above its own rank and swells with the amount. Absent = 1 all year. Only used with `fruit`.
   */
  fruit?: Keyframe<number>[];
  /** Fruit colour keyframes (ripening). Absent = a red (`DEFAULT_FRUIT_COLOR`) all year. Only used with `fruit`. */
  fruitColor?: Keyframe<HexColor>[];
  /**
   * Leaf Palettes: alternative leaf colours across Season (at least one). The Seed picks one per tree
   * (see `pickLeafPalette`), whose `leafColor` then replaces the `leafColor` track above; the
   * coverage, Flower and Fruit timing stay. Absent = every tree draws `leafColor`.
   */
  leafPalettes?: LeafPalette[];
}

/**
 * A Leaf Palette: one alternative set of leaf colours across Season, with a matching accent colour
 * (for the bark; shadings that don't use it ignore it).
 */
export interface LeafPalette {
  /** Leaf colour keyframes, as the Season Profile's `leafColor`. */
  leafColor: Keyframe<HexColor>[];
  /** The accent colour that goes with these leaves. */
  accent: HexColor;
}

/** Per-tree response to the scene-wide Wind. All 0 (stiff) .. 1 (very flexible). */
export interface WindResponseDefinition {
  /** Sway of the trunk. */
  trunk: number;
  /** Sway of the branches. */
  branches: number;
  /** Flutter of the leaves. */
  leaves: number;
  /** Sway speed multiplier (> 0; 1 = default). */
  frequency: number;
}

/** Seed ranges that are not tied to one tree part. All 0 (none) .. 1. */
export interface VariationDefinition {
  /** How much the Seed shifts bark and leaf colours. */
  color: number;
  /** How much the Seed shifts the timing of Growth (fraction of the 0..1 range). */
  growth: number;
  /** How much the Seed shifts the timing of Season (fraction of the 0..1 range). */
  season: number;
}

interface SculptBase {
  /** The Seed the Sculpt was made on; every other Seed ignores it (ADR 0003). */
  seed: number;
  /** Branch path, e.g. "0" (trunk / first Stem), "1" (second Stem) or "0.3.1". */
  path: string;
}
/** Cut: removes a branch and everything growing from it. */
export interface CutSculpt extends SculptBase {
  action: 'cut';
}
/** Rotates (Euler XYZ, radians) and scales a branch around its base. */
export interface MoveSculpt extends SculptBase {
  action: 'move';
  rotation: Vec3Tuple;
  /** Length scale (> 0). */
  scale: number;
}
/** Sets the leaf coverage (0..1) of a branch and everything growing from it. */
export interface LeavesSculpt extends SculptBase {
  action: 'leaves';
  coverage: number;
}
/** A hand edit made in the Tree Editor on a Tree, tied to one Seed and addressed by branch path. */
export type TreeSculpt = CutSculpt | MoveSculpt | LeavesSculpt;
/** A Sculpt of any Habit (each Habit Block holds its own kind). */
export type Sculpt = TreeSculpt | ClimberSculpt;

/**
 * Crown Outline (GLOSSARY.md): the shape the whole crown grows out to, a solid of revolution around the Tree's upright
 * axis. Branches grow longer or shorter so that the last twigs, and the leaves on them, end on it.
 */
export interface CrownOutlineDefinition {
  /** Height of the crown's top above the ground, metres (> 0), for a trunk of its own length; it varies with the trunk. */
  height: number;
  /** Radius at the crown's widest, metres (> 0). */
  radius: number;
  /** Share of `radius` by height: `t` 0 = the ground .. 1 = the top, values >= 0. */
  profile: Keyframe<number>[];
  /** How closely branches keep to it: 0 = their own lengths, 1 = right up to the outline (0..1). */
  strength: number;
}

/** The Habit Block of a Tree (ADR 0035): its shape (a trunk and branch levels) and the Sculpts made on it. */
export interface TreeBlock {
  trunk: TrunkDefinition;
  /** Branching levels below the trunk (0..{@link MAX_BRANCH_LEVELS} entries). */
  branches: BranchLevelDefinition[];
  /** The shape the branches grow out to; absent = none, every branch keeps its own length. */
  crownOutline?: CrownOutlineDefinition;
  /** Roots on every Stem; absent = none. */
  roots?: RootsDefinition;
  sculpts: TreeSculpt[];
}

/**
 * How a Climber climbs (GLOSSARY.md): `cling` sticks to any surface (ivy); `twine` winds round thin
 * Supports (a Twiner: wisteria, clematis, ADR 0037); `scramble` leans on its Host, arches over edges and
 * tops and holds fast only where an Attachment Point ties it in (a Scrambler: the climbing rose).
 */
export type ClimbingWay = 'cling' | 'twine' | 'scramble';
/** Every way of climbing this version of the library grows. */
export const CLIMBING_WAYS: readonly ClimbingWay[] = ['cling', 'twine', 'scramble'];

/**
 * Twining Type (GLOSSARY.md): how a Twiner holds its Support. `stem`: the shoot itself winds round as a
 * helix (wisteria); `leafStalk`: the stem runs along the Support and curled leaf stalks hook round it (clematis).
 */
export type TwiningType = 'stem' | 'leafStalk';
/** All Twining Types. */
export const TWINING_TYPES: readonly TwiningType[] = ['stem', 'leafStalk'];

/** Twining Hand (GLOSSARY.md): which way a stem Twiner winds, seen from above. */
export type TwiningHand = 'anticlockwise' | 'clockwise';
/** All Twining Hands. */
export const TWINING_HANDS: readonly TwiningHand[] = ['anticlockwise', 'clockwise'];

/**
 * How a Twiner twines (ADR 0037): only in the Habit Block of a Climber that `climbs: 'twine'`. Supports are
 * never declared: where a Strand touches its Host, it measures the Host's thickness there, and anything
 * thinner than Max Support is a Support.
 */
export interface TwiningDefinition {
  /** Twining Type: `'stem'` winds a helix, `'leafStalk'` runs along and hooks with its leaf stalks. */
  type: TwiningType;
  /** Twining Hand: which way a stem Twiner winds seen from above (*Wisteria sinensis*: anticlockwise). */
  hand: TwiningHand;
  /** Pitch, metres (> 0): how far a stem Twiner climbs along its Support per full turn. */
  pitch: number;
  /** Max Support, metres (> 0): the thickest Support it can wind round, as a diameter (wisteria about 0.2, clematis about 0.03). */
  maxSupport: number;
}

interface ClimberSculptBase {
  /** The Seed the Sculpt was made on; every other Seed ignores it (ADR 0003). */
  seed: number;
  /** The Strand it is made on: a Leader `"<Leader>"` (`"0"`, `"1"`, ...) or a Side Strand `"<Leader>.<Side Strand>"` (`"0.12"`). */
  strand: string;
  /** Its point: the distance along the Strand from the Strand's start, metres (>= 0). */
  distance: number;
}
/** Cut on a Climber: prunes the Strand from its point onward, with the Side Strands growing past it (distance 0 removes the whole Strand). */
export interface ClimberCutSculpt extends ClimberSculptBase {
  action: 'cut';
}
/** Sets the leaf coverage (0..1) of a Strand from its point onward, with the Side Strands growing past it. */
export interface ClimberLeavesSculpt extends ClimberSculptBase {
  action: 'leaves';
  coverage: number;
}
/**
 * Rotates (Euler XYZ, radians, in the Climber's space) and scales the free part of a Strand at its point (a
 * Curtain, or a Strand strung in the air) about its last cling, with the Side Strands growing from that part.
 * Clinging parts never move (cling wins): a Move whose part clings anywhere is Dormant.
 */
export interface ClimberMoveSculpt extends ClimberSculptBase {
  action: 'move';
  rotation: Vec3Tuple;
  /** Length scale (> 0). */
  scale: number;
}
/**
 * A Climber Sculpt (ADR 0031): a hand edit tied to one Seed and addressed by Strand and distance along it, so
 * it follows the same Strand on any Host. Where its point does not exist on the current routing it is a
 * Dormant Sculpt: kept, doing nothing until the Strand reaches the point again.
 */
export type ClimberSculpt = ClimberCutSculpt | ClimberLeavesSculpt | ClimberMoveSculpt;

/**
 * The Habit Block of a Climber (ADR 0024, ADR 0029): how its Strands grow over a Host. The Host itself
 * is never part of the Definition: the app gives it at `createPlant`.
 *
 * Its Twist (ADR 0028), set by a Fantasy Style or Stylized Painterly, is as on a branch, but cling wins: free
 * parts (Curtains, Strands strung between Attachment Points, a Twiner's or Scrambler's loose shoots) take it
 * fully, while a clinging part never leaves its surface (a Snake wanders sideways along it, a Corkscrew lies
 * straight). On a Strand `twists` counts per metre (0.25..16, not only whole numbers) and `twistCurve` has no effect.
 */
export interface ClimberBlock extends TwistSettings {
  /** How it climbs: `'cling'` (any surface, like ivy), `'twine'` (round thin Supports, a Twiner) or `'scramble'` (leans and arches, tied in at Attachment Points, like a climbing rose). */
  climbs: ClimbingWay;
  /** How a Twiner twines: present exactly when `climbs` is `'twine'` (filled from DEFAULT_TWINING when left out). */
  twining?: TwiningDefinition;
  /**
   * Reach range `[min, max]`, metres (> 0, min <= max): how far its Strands grow from the Rooting Point
   * along themselves when fully grown. The Seed picks the Reach in this range; the app may lower it per
   * Climber (`createPlant(..., { reach })`).
   */
  reach: [number, number];
  /** Leaders (integer 1..16): the few long Strands that grow first from the Rooting Point and head up the Host. */
  leaders: number;
  /** Side Strand spacing, metres (> 0): how far apart along a Leader Side Strands may branch off. */
  sideSpacing: number;
  /** Density (0..1): the share of those places where a Side Strand grows; 0 = Leaders only, 1 = a dense mat. */
  density: number;
  /** Hang (0..1): how readily a Strand leaves the Host at an edge or overhang and hangs as a Curtain. */
  hang: number;
  /** Leader Lag (0..0.9): how much later over Growth 0..1 Side Strands start than their Leader passed them. */
  leaderLag: number;
  /** Climbing Tendency (0..1): how strongly Strands seek upward along a surface rather than wander across it. */
  climbingTendency: number;
  /** Leaf Lift, degrees (0..90): how far clinging leaves tilt up and away from the Host instead of lying flat. */
  leafLift: number;
  /** Leaf spacing, metres (> 0): the distance between leaves along a Strand (leaves are counted per metre). */
  leafSpacing: number;
  /**
   * Juvenile/adult split (0..1): Strands are adult past this fraction of the Reach from the Rooting Point
   * (the far, upper part, where a Clinger flowers); juvenile before it.
   */
  adultFrom: number;
  /** Strand radius at the Rooting Point, metres (> 0); Strands taper towards their tips, Side Strands are thinner. */
  radius: number;
  /** Faces around a Strand (integer >= 3): its polygon detail, set by the Style. Side Strands get one face fewer (at least 3). */
  sides: number;
  /**
   * Sections per metre of Strand (> 0): its polygon detail along it, set by the Style; Side Strands get half as many.
   * Never finer than the routing step (20 per metre); twisted parts get the extra Sections their Twist needs
   * (3 per Snake turn, 6 per Corkscrew turn). Absent = one Section per routing step.
   */
  sections?: number;
  /** Climber Sculpts (ADR 0031), applied in order after every routing and Re-route. */
  sculpts: ClimberSculpt[];
}

/**
 * The Stems of a Shrub (ADR 0027): a clump of many thin Stems growing from the ground, with no trunk,
 * Root Flare or Roots. The Seed picks how many, where each stands in the clump and when each sprouts.
 * A Stem's place in the clump runs from 0 (the centre) to 1 (the edge): it stands that far out on the
 * clump and leans that share of `fan` out. The Crown Shape curves (ADR 0004) scale a Stem's length and
 * lean by its place, so the Stems fit a mound or a ball outline.
 */
export interface StemsDefinition extends TwistSettings {
  /** Stem count range `[min, max]` (integers, 1 <= min <= max): the Seed picks the number of Stems in it. */
  count: [number, number];
  /** Stem length at full Growth, metres (> 0), before the length curve and variation. */
  length: number;
  /** Seed range: the Seed scales each Stem's length by up to ± this fraction (0..1). */
  lengthVariation: number;
  /** Radius at the base, metres (> 0). */
  radius: number;
  /** Tip radius as a fraction of the base radius (0 = point, 1 = cylinder). */
  taper: number;
  /** Number of sides around a Stem (integer >= 3). */
  sides: number;
  /** Number of sections along a Stem (integer >= 1). */
  sections: number;
  /** Seed range: random wander of a Stem's course at every Section (0..1), as a branch level's `bend`. */
  bend: number;
  /** Clump radius, metres (>= 0): how far from the centre the outermost Stems stand at the ground. */
  clumpRadius: number;
  /** Fan, degrees (0..90): how far the outermost Stems lean out from upright; inner Stems lean less. */
  fan: number;
  /** Arch (0..1): how far gravity bends the Stems over towards their tips; 0 = straight, 1 = arching over. */
  arch: number;
  /**
   * Crown Shape length curve over a Stem's place in the clump (0 = centre .. 1 = edge): multiplies its
   * length. Absent = flat (1). A mound or a ball has long centre Stems and shorter edge ones.
   */
  lengthProfile?: Keyframe<number>[];
  /** Crown Shape angle curve over a Stem's place in the clump (0 = centre .. 1 = edge): multiplies its lean. Absent = flat (1). */
  angleProfile?: Keyframe<number>[];
}

/** A Sculpt on a Shrub: the same as on a Tree, addressed by branch path (a Stem is "0", "1", ...). */
export type ShrubSculpt = TreeSculpt;

/**
 * The Habit Block of a Shrub (ADR 0027): its clump of Stems, the Tree's branch levels hung on them and
 * the Sculpts made on it.
 */
export interface ShrubBlock {
  stems: StemsDefinition;
  /** Branching levels on the Stems (0..{@link MAX_BRANCH_LEVELS} entries), as on a Tree. */
  branches: BranchLevelDefinition[];
  sculpts: ShrubSculpt[];
}

/** The look every Habit shares (ADR 0023): everything in a Plant Definition outside its Habit Block. */
export interface PlantLook {
  schemaVersion: typeof CURRENT_SCHEMA_VERSION;
  /** Optional human-readable name. */
  name: string;
  /** Id of the Species this Definition was made from by `Style.apply` (e.g. `'oak'`). Optional; never changes geometry. */
  species?: string;
  /** Scientific Name of that Species (e.g. `'Quercus robur'`), copied by `Style.apply`. Optional; never changes geometry. */
  scientificName?: string;
  /** Short description of that Species (1-2 sentences), copied by `Style.apply`. Optional; never changes geometry. */
  description?: string;
  leaves: LeavesDefinition;
  /** Flowers on the outermost twigs; absent = none. */
  flowers?: FlowersDefinition;
  /** Fruit on the outermost twigs; absent = none. */
  fruit?: FruitDefinition;
  materials: MaterialsDefinition;
  season: SeasonProfileDefinition;
  wind: WindResponseDefinition;
  variation: VariationDefinition;
}

/** A Tree Definition: a Plant Definition of Habit Tree, whose shape is in its `tree` Habit Block. */
export interface TreeDefinition extends PlantLook {
  habit: 'tree';
  tree: TreeBlock;
}

/** A Climber Definition: a Plant Definition of Habit Climber, whose shape is in its `climber` Habit Block. */
export interface ClimberDefinition extends PlantLook {
  habit: 'climber';
  climber: ClimberBlock;
}

/** A Shrub Definition: a Plant Definition of Habit Shrub, whose shape is in its `shrub` Habit Block. */
export interface ShrubDefinition extends PlantLook {
  habit: 'shrub';
  shrub: ShrubBlock;
}

/**
 * The full parameter set that describes how a Plant is generated, independent of any Seed: the shared
 * look plus exactly one Habit Block, named after its `habit` (ADR 0035). Narrow it on `habit`.
 */
export type PlantDefinition = TreeDefinition | ClimberDefinition | ShrubDefinition;

/** A Plant Definition whose Habit grows branch levels on Stems: a Tree (on its trunk) or a Shrub (on its clump). */
export type BranchingDefinition = TreeDefinition | ShrubDefinition;

/**
 * Deep partial for Definition input. Objects may omit fields (they get defaults); arrays
 * replace the default array as a whole. Branch levels may be partial (missing fields come
 * from {@link DEFAULT_BRANCH_LEVEL}); keyframes and Sculpts must be complete.
 */
export type DeepPartial<T> = T extends (infer U)[]
  ? (U extends Keyframe<unknown> | Sculpt ? U : DeepPartial<U>)[]
  : T extends object
    ? { [K in keyof T]?: DeepPartial<T[K]> }
    : T;

/**
 * What callers may pass for one Habit: `schemaVersion` and `habit`, plus any subset of the other fields
 * (the Habit Block itself is required, but may be partial); the rest is defaulted.
 */
type DefinitionInputOf<D extends PlantDefinition> = D extends PlantDefinition
  ? { schemaVersion: number; habit: D['habit'] } & DeepPartial<Omit<D, 'schemaVersion' | 'habit'>>
  : never;

/**
 * What callers may pass: a Definition of any Habit with any subset of its fields; the rest is defaulted.
 * Older `schemaVersion`s (another shape, e.g. parsed JSON) are accepted at runtime and migrated.
 */
export type PlantDefinitionInput = DefinitionInputOf<PlantDefinition>;
/** {@link PlantDefinitionInput} of Habit Tree. */
export type TreeDefinitionInput = DefinitionInputOf<TreeDefinition>;
/**
 * The Plant Definition that a parse of `I` gives: narrowed by its `habit` when its type says it, a Tree for
 * a Definition from before Habits (Schema Version 1-3, no `habit`), and any Plant Definition otherwise
 * (unknown input such as a JSON string).
 */
export type DefinitionOf<I> = I extends { habit: infer H }
  ? H extends PlantDefinition['habit']
    ? Extract<PlantDefinition, { habit: H }>
    : PlantDefinition
  : I extends string
    ? PlantDefinition
    : I extends Record<string, unknown> | object
      ? unknown extends I
        ? PlantDefinition
        : TreeDefinition
      : PlantDefinition;

/** {@link PlantDefinitionInput} of Habit Climber. */
export type ClimberDefinitionInput = DefinitionInputOf<ClimberDefinition>;
/** {@link PlantDefinitionInput} of Habit Shrub. */
export type ShrubDefinitionInput = DefinitionInputOf<ShrubDefinition>;
