// Tree Definition helpers shared by tests.
import { DEFAULT_DEFINITION } from '../src/definition';

/**
 * `definition` with Tip Branches off on every level (absent `tree.branches` are the default levels): every parent
 * ends in a stump, the tree from before Tip Branches (ADR 0019).
 */
export const withoutTipBranches = <T extends { tree?: { branches?: readonly object[] } }>(definition: T): T => ({
  ...definition,
  tree: { ...definition.tree, branches: (definition.tree?.branches ?? DEFAULT_DEFINITION.tree.branches).map((level) => ({ ...level, tipBranches: 0 })) },
});
