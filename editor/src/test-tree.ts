// For tests that design a Tree: the Tree's Habit Block of a Definition (the editor's state holds any Habit).
import type { PlantDefinition, TreeBlock } from '@casmo/tree.js';

/** The `tree` Habit Block; throws when the Definition is of another Habit. */
export function treeOf(definition: PlantDefinition): TreeBlock {
  if (definition.habit !== 'tree') throw new Error(`Expected a Tree, got Habit "${definition.habit}"`);
  return definition.tree;
}
