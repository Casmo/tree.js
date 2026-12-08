import { describe, expect, it } from 'vitest';
import { DEFAULT_DEFINITION, extendDefinition, parseDefinition, type TreeDefinition } from '@casmo/tree.js';
import lowPoly from '@casmo/tree.js/styles/low-poly';
import { treeCodeSnippet } from './export-code';
import { loadStart } from './starts';
import { parseTreeDefinition } from './store';

/** Evaluates the object literal assigned to `const definition = ... satisfies PlantDefinitionInput;`. */
function inlinedDefinition(snippet: string): unknown {
  const match = /const definition = ([\s\S]*?) satisfies PlantDefinitionInput;/.exec(snippet);
  expect(match).not.toBeNull();
  return new Function(`return (${match![1]});`)();
}

const sculpted: TreeDefinition = extendDefinition(lowPoly.broadleaf, {
  name: 'My "quoted" oak',
  tree: {
    trunk: { length: 6.25 },
    sculpts: [{ seed: 7, path: '0.1', action: 'cut' }],
  },
});

const state = { definition: sculpted, seed: 7, growth: 0.8, season: 0.65 };

describe('Copy code snippet', () => {
  it('three.js: imports, the Definition inline as a typed constant and createTree with the current Seed, Growth and Season', () => {
    const snippet = treeCodeSnippet(state, 'three');
    expect(snippet).toContain("import { createTree, type PlantDefinitionInput } from '@casmo/tree.js';");
    expect(snippet).toContain('const tree = createTree(definition, { seed: 7, growth: 0.8, season: 0.65 });');
    expect(snippet).not.toContain('@casmo/tree.js/styles');
    expect(snippet).not.toContain('@casmo/tree.js/react');
  });

  it('React: imports and a <Tree definition> with the current Seed, Growth and Season', () => {
    const snippet = treeCodeSnippet(state, 'react');
    expect(snippet).toContain("import type { PlantDefinitionInput } from '@casmo/tree.js';");
    expect(snippet).toContain("import { Tree } from '@casmo/tree.js/react';");
    expect(snippet).toContain('<Tree definition={definition} seed={7} growth={0.8} season={0.65} />');
    expect(snippet).not.toContain('createTree');
  });

  it.each(['three', 'react'] as const)('%s: the inlined Definition parses back to the same Definition', (target) => {
    const snippet = treeCodeSnippet(state, target);
    expect(parseDefinition(inlinedDefinition(snippet))).toEqual(sculpted);
  });

  it.each(['three', 'react'] as const)('%s: keeps each level\'s Tip Branches, 0 included', (target) => {
    const branches = sculpted.tree.branches.map((level, i) => ({ ...level, tipBranches: i === 0 ? 2 : 0 }));
    const snippet = treeCodeSnippet({ ...state, definition: { ...sculpted, tree: { ...sculpted.tree, branches } } }, target);
    expect(parseTreeDefinition(inlinedDefinition(snippet)).tree.branches.map((level) => level.tipBranches)).toEqual(branches.map((level) => level.tipBranches));
  });

  it('writes identifier keys unquoted and keeps other keys and strings intact', () => {
    const snippet = treeCodeSnippet({ ...state, definition: DEFAULT_DEFINITION }, 'three');
    expect(snippet).toMatch(/^ {2}schemaVersion: \d+,$/m);
    expect(snippet).not.toMatch(/^\s*"schemaVersion":/m);
    expect(inlinedDefinition(snippet)).toEqual(DEFAULT_DEFINITION);
  });

  it.each(['three', 'react'] as const)('%s: a fantasy tree (Twist, Leaf Palettes, Inner Glow) parses back to the same Definition', async (target) => {
    const enchanted = extendDefinition(await loadStart('pine/enchanted'), { materials: { innerGlow: { leaf: 1.65, veins: 0.4 } } });
    expect(enchanted.season.leafPalettes?.length).toBeGreaterThan(0);
    const snippet = treeCodeSnippet({ ...state, definition: enchanted }, target);
    expect(parseDefinition(inlinedDefinition(snippet))).toEqual(enchanted);
  });
});
