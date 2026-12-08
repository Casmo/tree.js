import { describe, expect, it } from 'vitest';
import { DEFAULT_BRANCH_LEVEL, DEFAULT_DEFINITION, extendDefinition } from '@casmo/tree.js';
import { getAt, setAt } from './definition-path';

const base = extendDefinition(DEFAULT_DEFINITION, {
  tree: {
    branches: [
      { ...DEFAULT_BRANCH_LEVEL, count: 5, angle: 30 },
      { ...DEFAULT_BRANCH_LEVEL, count: 3, angle: 60 },
    ],
  },
});

describe('Definition paths', () => {
  it('reads a parameter by dotted path', () => {
    expect(getAt(base, 'tree.trunk.length')).toBe(DEFAULT_DEFINITION.tree.trunk.length);
    expect(getAt(base, 'tree.branches.1.angle')).toBe(60);
    expect(getAt(base, 'nope.x')).toBeUndefined();
  });

  it('changes one parameter and nothing else', () => {
    const next = setAt(base, 'tree.trunk.length', 9);
    expect(next.tree.trunk).toEqual({ ...base.tree.trunk, length: 9 });
    expect({ ...next, tree: { ...next.tree, trunk: base.tree.trunk } }).toEqual(base);
  });

  it('changes one field of one branch level, keeping the other levels and fields', () => {
    const next = setAt(base, 'tree.branches.1.count', 8);
    expect(next.tree.branches).toEqual([base.tree.branches[0], { ...base.tree.branches[1], count: 8 }]);
  });

  it('removes an optional field or block when set to undefined', () => {
    const withExtras = setAt(setAt(base, 'tree.trunk.stems', 3), 'fruit', { type: 'nut' });
    expect(withExtras.tree.trunk.stems).toBe(3);
    expect(withExtras.fruit?.type).toBe('nut');
    const without = setAt(setAt(withExtras, 'tree.trunk.stems', undefined), 'fruit', undefined);
    expect(without).toEqual(base);
    expect(without.tree.trunk).not.toHaveProperty('stems');
    expect(without).not.toHaveProperty('fruit');
  });

  it('validates the result', () => {
    expect(() => setAt(base, 'tree.trunk.length', -2)).toThrow(/trunk\.length/);
  });
});
