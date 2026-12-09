// Plant Definition helpers shared by tests.
import { DEFAULT_DEFINITION, DEFAULT_SHRUB_DEFINITION } from '../src/definition';

type Levels = { branches?: readonly object[] };

/**
 * `definition` with Tip Branches off on every level of its Habit Block (a Tree's or a Shrub's; absent `branches`
 * are the Habit's default levels): every parent ends in a stump, the tree from before Tip Branches (ADR 0019).
 */
export const withoutTipBranches = <T extends object>(definition: T): T => {
  const shrub = (definition as { habit?: string }).habit === 'shrub';
  const key = shrub ? 'shrub' : 'tree';
  const block = (definition as Record<string, Levels | undefined>)[key];
  const defaults = shrub ? DEFAULT_SHRUB_DEFINITION.shrub.branches : DEFAULT_DEFINITION.tree.branches;
  return { ...definition, [key]: { ...block, branches: (block?.branches ?? defaults).map((level) => ({ ...level, tipBranches: 0 })) } };
};
