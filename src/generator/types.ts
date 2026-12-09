import type { CrownVolume } from './crown';

export type Vec3 = [number, number, number];

/** One point on a branch's centre line. */
export interface SkeletonPoint {
  position: Vec3;
  radius: number;
}

/**
 * One branch of the skeleton. `path` is stable for a given Definition and Seed
 * (ADR 0003): the trunk is "0", its children "0.0", "0.1", ... (ticket #4). Extra Stems are "1", "2", ...
 */
export interface SkeletonBranch {
  path: string;
  /** Path of the parent branch, or null for the trunk. */
  parent: string | null;
  /** 0 = trunk, 1 = first branching level, ... */
  level: number;
  /** Where the branch sits on its parent, as a fraction (0..1) of the parent's length; 0 for the trunk. */
  attach: number;
  /** Unit direction the branch leaves its parent in (before bend and gravity); straight up for the trunk. */
  direction: Vec3;
  points: SkeletonPoint[];
  /**
   * How far a Corkscrew's cross-section rolls around its centre line from base to tip, radians, on top
   * of parallel transport (ADR 0016): spin × 2π × Twists, spread evenly along its length. Its bark, side
   * branches, leaves and Fruit roll with it. Absent (no roll) for a Snake, without Twist and for Roots.
   */
  roll?: number;
  /**
   * True for a Tip Branch (GLOSSARY.md): it grows from the very tip of its parent (`attach` 1) and carries
   * it on, and sprouts as soon as its parent is grown. Its first point sits a little inside the parent, the
   * parent's tip radius back along its centre line (at most its last section), so the joint shows no gap
   * (ADR 0021). Absent for side branches, Stems and Roots.
   */
  tip?: true;
  /**
   * A Shrub's Stem only (ADR 0027): when it sprouts from the ground, as a share (0..1) of the Growth
   * timeline before the warp of `variation.growth`; the Seed picks it, so a young Shrub has only a few Stems.
   * Absent for every other part: a Tree's Stems are there from Growth 0.
   */
  sprout?: number;
}

/**
 * One Root (ADR 0007). It has the shape of a `SkeletonBranch`, but it is not a branch: `path` is
 * `<stem path>/r<i>` (e.g. "0/r0") and `parent` is its Stem's path. `level` and `attach` are only
 * placeholders for Roots (always 0) so the wood mesh can sweep a Root like the trunk; they do not mean a
 * branching level or a place on the Stem. `direction` is the way the Root leaves the Root Flare (out and down).
 */
export type SkeletonRoot = SkeletonBranch;

/**
 * One leaf. `id` is `<branch path>/<index>`, stable for a given Definition and Seed,
 * so leaf Sculpts (painting) can address it.
 */
export interface SkeletonLeaf {
  id: string;
  /** Path of the branch the leaf grows on. */
  branch: string;
  /** Index of the leaf on its branch (0 nearest the branch base). */
  index: number;
  /** Where the leaf sits on its branch, as a fraction (0..1) of the branch length. */
  attach: number;
  /** Attachment point on the branch centre line. */
  position: Vec3;
  /** Unit vector from the attachment point to the leaf tip. */
  direction: Vec3;
  /** Unit normal of the leaf card's front face. */
  normal: Vec3;
  /** Leaf length (base to tip). */
  size: number;
  /**
   * The Seed's colour variation for this leaf: an RGB multiplier, each channel within
   * 1 ± the Definition's `variation.color`. The leaf material multiplies its (Season) colour
   * by it; the geometry's vertex `colors` hold the same values.
   */
  tint: Vec3;
}

/**
 * One Fruit (ADR 0006). `id` is `<branch path>/<index>`, stable for a given Definition and Seed.
 */
export interface SkeletonFruit {
  id: string;
  /** Path of the (outermost) branch the Fruit grows on. */
  branch: string;
  /** Index of the Fruit on its branch (0 nearest the branch base). */
  index: number;
  /** Where the Fruit sits on its branch, as a fraction (0..1) of the branch length. */
  attach: number;
  /** Attachment point on the branch centre line (the top of the Fruit). */
  position: Vec3;
  /** Unit vector from the attachment point through the Fruit (down for hanging Fruit). */
  direction: Vec3;
  /** A unit vector perpendicular to `direction` (orients the Fruit's shape). */
  normal: Vec3;
  /** Fruit length (attachment to far end). */
  size: number;
  /** The Seed's colour variation for this Fruit (RGB multiplier, as for leaves); also its vertex colour. */
  tint: Vec3;
}

/**
 * One Flower (ADR 0026). `id` is `<branch path>/<index>`, stable for a given Definition and Seed. Its
 * `direction` is its pose (facing out or up, hanging, standing; see `FlowerType`).
 */
export type SkeletonFlower = SkeletonFruit;

/** The skeleton of a Tree: Stems and branch levels, with leaves, Flowers, Fruit and Roots. */
export interface TreeSkeleton {
  habit: 'tree';
  /** Stems (trunks) first, then breadth first: all of level 1, all of level 2, ... */
  branches: SkeletonBranch[];
  leaves: SkeletonLeaf[];
  /** Fruit on the outermost twigs (empty without a `fruit` block). */
  fruit: SkeletonFruit[];
  /** Flowers on the fully grown outermost twigs (empty without a `flowers` block). */
  flowers: SkeletonFlower[];
  /**
   * Roots (ADR 0007), Stem by Stem (empty without a `roots` block), with paths `<stem path>/r<i>`
   * (e.g. "0/r0", "0/r1") and their Stem's path as `parent` (see `SkeletonRoot`).
   * Not in `branches`, where parentless entries are the Stems.
   */
  roots: SkeletonRoot[];
}

/** A custom per-vertex attribute: `itemSize` floats per vertex. */
export interface VertexAttribute {
  array: Float32Array;
  itemSize: number;
}

/**
 * Per-vertex attributes every tree mesh carries; Growth, Season and Wind (tickets #6-#8)
 * are computed from these in TSL, and may add their own entries.
 * A "part" is a branch (wood mesh) or a leaf (leaves mesh).
 *
 * Only when the Definition sets `materials.occlusion` (Structural Occlusion) is there also `aOcclusion`
 * (float, 0 = occluded .. 1 = open), baked on the fully grown tree with every leaf on from the depth in the
 * Crown Volume and the leaf cover above; independent of Season and of the strength (the material mixes that in).
 *
 * Leaf buffers also carry the twig each leaf rides on while it sprouts (ADR 0020): `aTwigGrowth` (vec2: the
 * twig's Growth window, start and end) and `aTwigOrigin` (vec3: the twig's base point, the pivot that carries
 * the leaf). A leaf's size is its own leaf curve times its twig's progress (see `growPositions`).
 *
 * A Climber that Rides a Host Tree (ADR 0025) carries what each vertex copies from the Tree where it clings
 * (free parts: where they last clung), only when some part rides (see `RideSample`): `aHostWind` (the Tree's
 * `aWind`), `aHostOrigin` (its `aOrigin`), `aHostGrowth` (vec3: the Tree's Growth window start and end, and
 * 1 where the vertex rides, 0 elsewhere), `aHostThicken` (the Tree's vertex normal × radius) and `aHostPhase`
 * (the point in the Tree's own space, its Wind phase). See `rideGrowPositions`.
 */
export interface PlantAttributes {
  [name: string]: VertexAttribute;
  /** Part level: 0 = trunk, n = branching level n, leaves = number of branch levels + 1, Fruit = levels + 2, Flowers = levels + 3. */
  aLevel: VertexAttribute;
  /** Position of the vertex along its part, 0 at the base to 1 at the tip. */
  aAlong: VertexAttribute;
  /** Where the part sits on its parent (0..1 of the parent's length); 0 for the trunk. */
  aAttach: VertexAttribute;
  /** Stable random number per part (0..1), from the Seed and the branch path / leaf id. */
  aRandom: VertexAttribute;
  /** Base point of the part (vec3): pivot for growing and swaying it. */
  aOrigin: VertexAttribute;
  /**
   * Growth (vec3): x = Growth at which the part starts to sprout, y = Growth at which it is fully
   * grown (its window, see `PlantData.growth`), z = distance of the vertex from the part's centre
   * line (the branch radius there; 0 for leaves and branch tips), used to thicken over Growth.
   */
  aGrowth: VertexAttribute;
  /**
   * Season (vec3): x = timing shift from the Seed (within ± `variation.season`), y = coverage rank,
   * z = flower rank (0..1, leaves only, for the Impostor's flower tint; 0 on wood). See `leafSeason` in src/season.
   * On Fruit: y = the Fruit's rank, z = 0 (see `fruitSeason`); on Flowers: y = the Flower's rank, z = 0 (see `flowerSeason`).
   */
  aSeason: VertexAttribute;
  /**
   * Wind weights (vec3, each 0..1): x = trunk sway (pinned at the ground, 1 at the trunk top),
   * y = branch sway (0 on the trunk, rising towards the outermost twigs), z = leaf flutter (0 on wood,
   * 0 at a leaf base, 1 at its tip). Fruit and Flowers have their twig's branch sway at the attachment point and no flutter;
   * a raceme's z runs from 0 to −1 instead (its pendulum swing). See `generator/wind.ts`.
   */
  aWind: VertexAttribute;
}

/** Plain geometry buffers (no three.js types), ready to wrap in a BufferGeometry. */
export interface GeometryBuffers {
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  /** Optional per-vertex colours, linear RGB (leaves). */
  colors?: Float32Array;
  indices: Uint32Array;
  attributes: PlantAttributes;
}

/** The span of Growth (0..1) over which one part grows from nothing to full size. */
export interface GrowthWindow {
  start: number;
  end: number;
}

/**
 * How one leaf grows (ADR 0020): its own window (from Leaf Start to Growth 1) and its twig's sprout,
 * which carries it: the twig's window and base point.
 */
export interface LeafGrowth {
  leaf: GrowthWindow;
  twig: GrowthWindow;
  twigOrigin: Vec3;
}

/**
 * The skeleton of a Shrub (ADR 0027): its clump of Stems and the branch levels on them, with leaves,
 * Flowers and Fruit. No Roots (`roots` is always empty).
 */
export interface ShrubSkeleton {
  habit: 'shrub';
  /** Stems first (with their `sprout`), then breadth first: all of level 1, all of level 2, ... */
  branches: SkeletonBranch[];
  leaves: SkeletonLeaf[];
  /** Fruit on the outermost twigs (empty without a `fruit` block). */
  fruit: SkeletonFruit[];
  /** Flowers on the fully grown outermost twigs (empty without a `flowers` block). */
  flowers: SkeletonFlower[];
  /** Always empty: a Shrub has no Roots (kept so every skeleton reads alike). */
  roots: SkeletonRoot[];
}

/** Growth windows per part, parallel to `TreeSkeleton.branches`, `.leaves`, `.fruit` and `.flowers`. */
export interface GrowthTiming {
  branches: GrowthWindow[];
  /** Each leaf's own window, from Leaf Start (plus its stagger) to Growth 1; it also rides on its twig's sprout (ADR 0020). */
  leaves: GrowthWindow[];
  /** Fruit grows only in the last part of Growth (from about 0.7), on a fully grown twig. */
  fruit: GrowthWindow[];
  /** Flowers grow from Flowering Growth (about 0.6), on a fully grown twig. */
  flowers: GrowthWindow[];
  /** Roots grow like the trunk: present from Growth 0 ({ start: 0, end: 0 }), scaled with the whole tree. Empty for a Shrub. */
  roots: GrowthWindow[];
}

/**
 * One node of a Climber's Strand: where the Strand is after one growth step, and everything its step
 * needs to go on from here, so a Strand can be replayed from any node (ADR 0029).
 */
export interface StrandNode {
  position: Vec3;
  /** Unit direction the Strand is heading in here (its momentum for the next step). */
  heading: Vec3;
  /** Unit normal of the Host surface the node clings to, facing out; null where the Strand is free (a Curtain). */
  normal: Vec3 | null;
  /** Distance from the Rooting Point along the Strands, metres. */
  distance: number;
  /** Free length: metres along the Strand since it last clung (0 where it clings). */
  free: number;
  /**
   * True once the Strand has let go of the Host at an edge or overhang (a Curtain): it then clings again only
   * where it runs into the Host, never because the Host is merely near.
   */
  released: boolean;
  /**
   * The name of the Attachment Point this Strand last clung at (on that node and every node after it), so it
   * heads on to the next point instead of turning back. Absent until it reaches one.
   */
  attachment?: string;
  /** The Strand's random state after this node: replaying from here continues with it. */
  state: number;
  /** A Twiner's own state here (ADR 0037); absent for every other Climber. */
  twining?: TwineState;
}

/** A Support a Twiner is wound on (ADR 0037), as it measured it where it holds it. */
export interface TwinedSupport {
  /** A point on the Support's axis, level with the node. */
  centre: Vec3;
  /** Unit axis of the Support, the way the Strand runs along it (up, on anything not level). */
  axis: Vec3;
  /** The Support's radius there (half its measured thickness), metres. */
  radius: number;
}

/**
 * Where a Twiner's Strand is in its search and hold (ADR 0037), stored in every node so a Strand replays
 * from any of them. A node held by a Support has `support`; a free one leans, flops or sprawls and searches.
 */
export interface TwineState {
  /** The Support it is wound on here, or null where it is not on one. */
  support: TwinedSupport | null;
  /** True on a Leader: only a Leader lets go of a level Support to look higher. */
  leader: boolean;
  /** Metres it has run along a level Support. */
  along: number;
  /** It takes hold only of Supports above this height (set when a Leader lets go of a level Support), or null. */
  above: number | null;
  /** The point on a Support within Reach it is heading for (its last search's find), or null. */
  target: Vec3 | null;
  /** The distance of its last search for a Support, or null before the first. */
  searched: number | null;
  /** It takes hold of no Support before this distance (a Side Strand leaving its Leader's Support). */
  holdFrom: number;
}

/**
 * One Strand of a Climber: a Leader (`id` "0", "1", ...) growing from the Rooting Point, or a Side Strand
 * (`id` "<Leader>.<k>", the k-th Side Strand place along its Leader) branching off one.
 */
export interface ClimberStrand {
  id: string;
  /** The Leader it branches off; null for a Leader. */
  parent: string | null;
  /** 0 for a Leader, 1 for a Side Strand. */
  level: number;
  /** Its nodes from base to tip; a Side Strand's first node is the Leader node it branches off. */
  nodes: StrandNode[];
}

/** The skeleton of a Climber (ADR 0029): Leaders and Side Strands routed over its Host, with their leaves. */
export interface ClimberSkeleton {
  habit: 'climber';
  /** Where it starts: the Plant's own position, settled on the nearest Host surface. */
  rootingPoint: Vec3;
  /** The Reach it grew to, metres: the Seed's pick in the Species' range, lowered by the app's limit. */
  reach: number;
  /** True when it found no Host surface within its Reach and spreads as ground cover on the ground plane. */
  groundCover: boolean;
  /** Leaders first, each followed by its Side Strands. */
  strands: ClimberStrand[];
  /** Leaves along the Strands, counted per metre; `branch` is the Strand id. */
  leaves: SkeletonLeaf[];
  /** Fruit on the adult part of the Strands, counted per metre; `branch` is the Strand id. */
  fruit: SkeletonFruit[];
  /** Flowers on the adult part of the Strands, counted per metre; `branch` is the Strand id. */
  flowers: SkeletonFlower[];
  /** A leaf-stalk Twiner's curled leaf stalks hooked round its Supports (ADR 0037); empty for every other Climber. */
  hooks: SkeletonHook[];
  /**
   * The Dormant Sculpts (ADR 0031): indices into the Habit Block's `sculpts` of the Sculpts made on this Seed
   * whose point does not exist on this routing, so they do nothing (yet). Computed, never saved.
   */
  dormant: number[];
}

/** A curled leaf stalk of a leaf-stalk Twiner, hooked round the Support where its leaf grows (ADR 0037). */
export interface SkeletonHook {
  /** The Strand it grows on. */
  strand: string;
  /** The id of the leaf whose stalk it is. */
  leaf: string;
  /** Its centre line, from the Strand round the Support. */
  points: Vec3[];
}

/** The skeleton of a Plant of any Habit, as its Habit's skeleton builder grew it; narrow it on `habit`. */
export type PlantSkeleton = TreeSkeleton | ClimberSkeleton | ShrubSkeleton;

/** The skeleton each Habit grows, by Habit. */
interface SkeletonByHabit {
  tree: TreeSkeleton;
  climber: ClimberSkeleton;
  shrub: ShrubSkeleton;
}
/** The skeleton a Plant Definition of type `D` grows. */
export type SkeletonOf<D extends { habit: keyof SkeletonByHabit }> = SkeletonByHabit[D['habit']];

/** Everything the Generator produces for one Definition + Seed. Pure data, Node-safe. */
export interface PlantData<S extends PlantSkeleton = PlantSkeleton> {
  seed: number;
  skeleton: S;
  /** Wood mesh: trunk and all branches, then the Roots. */
  wood: GeometryBuffers;
  /** Leaf cards, vertex coloured. Empty buffers for a bare tree. */
  leaves: GeometryBuffers;
  /** Fruit solids, vertex coloured (the Seed's tint). Empty buffers without Fruit. */
  fruit: GeometryBuffers;
  /** Flower solids, vertex coloured (the Seed's tint). Empty buffers without Flowers. */
  flowers: GeometryBuffers;
  /** When each part grows (the Seed shifts it within `variation.growth`). Also in the `aGrowth` attribute. */
  growth: GrowthTiming;
  /**
   * The Crown Volume: one ellipsoid around all leaves of the fully grown tree (every Stem's), in tree
   * space. Always computed, deterministic per Definition and Seed, and not part of the geometry or its
   * hash. Measure points against it with `crownDistance` and `crownNormal`.
   */
  crown: CrownVolume;
  /**
   * The length the Wind sway scales with (the Wind Response's height): a Tree's tallest Stem, a Climber's
   * Curtain sway length.
   */
  windHeight: number;
}
