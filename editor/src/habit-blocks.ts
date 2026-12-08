// Where a Habit keeps the parts the editor's shared panels edit (ADR 0035/0038): the branch levels live in
// the `tree` Habit Block of a Tree and the `shrub` one of a Shrub; a Climber has none.
import type { BranchLevelDefinition, DefinitionPatch, PlantDefinition } from '@casmo/tree.js';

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
