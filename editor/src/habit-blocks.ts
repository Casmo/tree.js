// Where a Habit keeps the parts the editor's shared panels edit (ADR 0035/0038): the branch levels live in
// the `tree` Habit Block of a Tree and the `shrub` one of a Shrub; a Climber has none.
import { parseDefinition, type BranchLevelDefinition, type ClimberDefinition, type ClimbingWay, type DefinitionPatch, type PlantDefinition } from '@casmo/tree.js';

/** The Habit Blocks that have branch levels. */
export type BranchingBlock = 'tree' | 'shrub';

/** The branch levels of a Definition and the Habit Block they are in, or null for a Habit without them. */
export function branchLevelsOf(definition: PlantDefinition): { block: BranchingBlock; branches: BranchLevelDefinition[] } | null {
  switch (definition.habit) {
    case 'tree':
      return { block: 'tree', branches: definition.tree.branches };
    case 'shrub':
      return { block: 'shrub', branches: definition.shrub.branches };
    default:
      return null;
  }
}

/** The patch that replaces the branch levels in `block`. */
export const branchLevelsPatch = (block: BranchingBlock, branches: BranchLevelDefinition[]): DefinitionPatch =>
  ({ [block]: { branches } }) as DefinitionPatch;

/**
 * A Climber that climbs the other way: a Twiner gets the default Twining (ADR 0037) and any other way drops it, as
 * the Twining block is for Twiners only. Unchanged (the same object) when it already climbs that way.
 */
export function withClimbingWay(definition: ClimberDefinition, climbs: ClimbingWay): ClimberDefinition {
  if (definition.climber.climbs === climbs) return definition;
  const block: Partial<ClimberDefinition['climber']> = { ...definition.climber, climbs };
  delete block.twining;
  return parseDefinition({ ...definition, climber: block }) as ClimberDefinition;
}
