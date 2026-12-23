// Plant Definition helpers shared by tests.
import { DEFAULT_DEFINITION, DEFAULT_SHRUB_DEFINITION, type PlantDefinition, type TreeDefinition } from '../src/definition';
import { withMaterialFeatures } from '../src/styles/material-features';
import type { PlantStyle } from '../src/styles/types';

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

/**
 * A built-in Style with its suggested Material Features (which it sets by default, ADR 0042) left off: for tests
 * that compare a Plant without a feature to one with it. A Definition it restyles keeps its own features.
 */
export const plainStyle = (style: PlantStyle): PlantStyle => ({
  ...style,
  broadleaf: withMaterialFeatures(style.broadleaf, {}) as TreeDefinition,
  conifer: withMaterialFeatures(style.conifer, {}) as TreeDefinition,
  apply: ((source: Parameters<PlantStyle['apply']>[0], ...rest: [never?, never?]) => {
    const drawn = style.apply(source, ...rest) as PlantDefinition;
    return 'schemaVersion' in source ? drawn : withMaterialFeatures(drawn, {});
  }) as PlantStyle['apply'],
});
