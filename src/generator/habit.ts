import type { PlantDefinition } from '../definition';
import type { StemSweep } from './mesh';
import type { GrowthTiming, GrowthWindow, PlantSkeleton, SkeletonBranch } from './types';

/**
 * The seam between a Habit and the shared back end of the Generator (ADR 0023, ADR 0035). Each Habit
 * has its own skeleton builder that grows the parts of its shape; the back end turns them into meshes
 * with Growth, Season and Wind attributes, the Crown Volume and Structural Occlusion, the same for
 * every Habit. A new Habit adds a builder and its entry in `SKELETON_BUILDERS` (index.ts).
 */
export interface HabitSkeleton {
  /** The parts, Sculpted, with stable paths. */
  skeleton: PlantSkeleton;
  /** When each part grows, parallel to the skeleton's parts. */
  growth: GrowthTiming;
  /** The wood to sweep, in buffer order. Only parts listed here are in the wood mesh. */
  wood: WoodPart[];
  /**
   * The deepest branch level below the Stems (level 0). Leaves are drawn as level `levels + 1` and Fruit as
   * `levels + 2` (`aLevel`), and branch sway grows by level up to it.
   */
  levels: number;
  /**
   * True when the Stems sway like branches from the ground (a Shrub's thin Stems, ADR 0027) rather than
   * standing stiff like a trunk. Absent = a trunk.
   */
  swayingStems?: true;
}

/** One woody part to sweep: a branch (any level) or a Root. */
export interface WoodPart {
  part: SkeletonBranch;
  /** Faces around it. */
  sides: number;
  growth: GrowthWindow;
  /** A Stem's Root Flare; absent for every other part. */
  stem?: StemSweep;
}

/** A Habit's skeleton builder: a pure function of its (parsed) Definition and the Seed. */
export type SkeletonBuilder<D extends PlantDefinition> = (definition: D, seed: number) => HabitSkeleton;
