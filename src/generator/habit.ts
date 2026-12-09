import type { PlantDefinition } from '../definition';
import type { ClearZone, HostPoint, HostSurface, RideSample } from './host-surface';
import type { ClimberMode } from './strands';
import type { StemSweep } from './mesh';
import type { ClimberStrand, GrowthTiming, GrowthWindow, LeafGrowth, PlantSkeleton, SkeletonBranch, Vec3 } from './types';
import type { PartSway } from './wind';

/**
 * The seam between a Habit and the shared back end of the Generator (ADR 0023, ADR 0035). Each Habit
 * has its own skeleton builder that grows the parts of its shape and says how each part grows and
 * sways; the back end turns them into meshes with Growth, Season and Wind attributes, the Crown Volume
 * and Structural Occlusion, the same for every Habit. A new Habit adds a builder and its entry in
 * `SKELETON_BUILDERS` (index.ts).
 */
export interface HabitSkeleton {
  /** The parts, Sculpted, with stable paths. */
  skeleton: PlantSkeleton;
  /** When each part grows, parallel to the skeleton's parts. */
  growth: GrowthTiming;
  /** The wood to sweep, in buffer order. Only parts listed here are in the wood mesh. */
  wood: WoodPart[];
  /** How each leaf grows (its own window and the twig it rides on), parallel to the skeleton's leaves. */
  leafGrowth: LeafGrowth[];
  /** How each leaf sways (the sway of the wood it sits on, plus flutter), parallel to the skeleton's leaves. */
  leafSway: PartSway[];
  /**
   * A Climber's leaves: the Host normal where each leaf clings (it lies on the Host), null where it hangs free;
   * parallel to the skeleton's leaves. Leaf Masses hug the Host by it (ADR 0028). Absent for other Habits.
   */
  leafCling?: (Vec3 | null)[];
  /** How each Fruit sways (with its twig), parallel to the skeleton's Fruit. */
  fruitSway: PartSway[];
  /** How each Flower sways (with its twig), parallel to the skeleton's Flowers. */
  flowerSway: PartSway[];
  /**
   * The deepest wood level below level 0 (a Tree's or Shrub's branch levels, a Climber's Side Strands).
   * Leaves are drawn as level `levels + 1`, Fruit as `levels + 2` and Flowers as `levels + 3` (`aLevel`).
   */
  levels: number;
  /**
   * How the Plant sways as a whole: `height` is the length the Wind's sway amplitudes scale with (the Wind
   * Response's height), and `trunk` whether every vertex also gets trunk sway from its height above the
   * ground (`aWind.x`): a Tree bends from the ground, a Climber's clinging parts ride the Host.
   */
  wind: { height: number; trunk: boolean };
}

/** One woody part to sweep: a branch (any level) or a Root, or a Climber's Strand. */
export type WoodPart = BranchWood | StrandWood;

/** A branch or Root, swept as one part with one Growth window. */
export interface BranchWood {
  part: SkeletonBranch;
  /** Faces around it. */
  sides: number;
  growth: GrowthWindow;
  /** Its Wind sway; absent = none (a Root). */
  sway?: PartSway;
  /** A Stem's Root Flare; absent for every other part. */
  stem?: StemSweep;
}

/**
 * A Climber's Strand, swept segment by segment: each segment between two nodes grows out from its start
 * over its own Growth window, so the tip extends along the Host (ADR 0029).
 */
export interface StrandWood {
  strand: ClimberStrand;
  /** Faces around it. */
  sides: number;
  /** Radius at each node. */
  radii: number[];
  /** Growth window of each segment (node i to i + 1): one fewer than the nodes. */
  segments: GrowthWindow[];
  /** Branch sway (`aWind.y`, 0..1) at each node: 0 where it clings, rising with its distance from the last cling. */
  sway: number[];
  /** What each node copies from the Host Tree it Rides (ADR 0025); null where it rides nothing. Absent = none. */
  rides?: (RideSample | null)[];
  /**
   * The nodes that get a ring, in order from the first to the last node (the Style's Sections per metre, ADR 0028):
   * a Section spans the segments between two rings. Absent = every node (one Section per segment).
   */
  rings?: number[];
}

/** What a skeleton builder may be given besides its Definition and Seed: the runtime facts of one Plant. */
export interface GrowContext {
  /** A Climber's Host surfaces in its own space; absent = no Host (ground cover). Other Habits ignore it. */
  host?: HostSurface;
  /** A Climber's Reach limit, metres: lowers the Reach its Seed picks. Other Habits ignore it. */
  reach?: number;
  /** A Climber's Attachment Points in its own space (ADR 0024). Other Habits ignore them. */
  points?: readonly HostPoint[];
  /** A Climber's Clear Zones in its own space (ADR 0031). Other Habits ignore them. */
  clear?: readonly ClearZone[];
  /** A Climber's Climber Mode (default `auto`). Other Habits ignore it. */
  mode?: ClimberMode;
}

/** A Habit's skeleton builder: a pure function of its (parsed) Definition, the Seed and its context. */
export type SkeletonBuilder<D extends PlantDefinition> = (definition: D, seed: number, context: GrowContext) => HabitSkeleton;
