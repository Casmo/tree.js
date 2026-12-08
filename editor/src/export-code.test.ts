import { describe, expect, it } from 'vitest';
import { DEFAULT_DEFINITION, extendDefinition, parseDefinition, type TreeDefinition } from '@casmo/tree.js';
import lowPoly from '@casmo/tree.js/styles/low-poly';
import { plantCodeSnippet } from './export-code';
import { loadStart } from './starts';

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
    const snippet = plantCodeSnippet(state, 'three');
    expect(snippet).toContain("import { createTree, type PlantDefinitionInput } from '@casmo/tree.js';");
    expect(snippet).toContain('const tree = createTree(definition, { seed: 7, growth: 0.8, season: 0.65 });');
    expect(snippet).not.toContain('@casmo/tree.js/styles');
    expect(snippet).not.toContain('@casmo/tree.js/react');
  });

  it('React: imports and a <Tree definition> with the current Seed, Growth and Season', () => {
    const snippet = plantCodeSnippet(state, 'react');
    expect(snippet).toContain("import type { PlantDefinitionInput } from '@casmo/tree.js';");
    expect(snippet).toContain("import { Tree } from '@casmo/tree.js/react';");
    expect(snippet).toContain('<Tree definition={definition} seed={7} growth={0.8} season={0.65} />');
    expect(snippet).not.toContain('createTree');
  });

  it.each(['three', 'react'] as const)('%s: the inlined Definition parses back to the same Definition', (target) => {
    const snippet = plantCodeSnippet(state, target);
    expect(parseDefinition(inlinedDefinition(snippet))).toEqual(sculpted);
  });

  it.each(['three', 'react'] as const)('%s: keeps each level\'s Tip Branches, 0 included', (target) => {
    const branches = sculpted.tree.branches.map((level, i) => ({ ...level, tipBranches: i === 0 ? 2 : 0 }));
    const snippet = plantCodeSnippet({ ...state, definition: { ...sculpted, tree: { ...sculpted.tree, branches } } }, target);
    expect((parseDefinition(inlinedDefinition(snippet)) as TreeDefinition).tree.branches.map((level) => level.tipBranches)).toEqual(branches.map((level) => level.tipBranches));
  });

  it('writes identifier keys unquoted and keeps other keys and strings intact', () => {
    const snippet = plantCodeSnippet({ ...state, definition: DEFAULT_DEFINITION }, 'three');
    expect(snippet).toMatch(/^ {2}schemaVersion: \d+,$/m);
    expect(snippet).not.toMatch(/^\s*"schemaVersion":/m);
    expect(inlinedDefinition(snippet)).toEqual(DEFAULT_DEFINITION);
  });

  it.each(['three', 'react'] as const)('%s: a fantasy tree (Twist, Leaf Palettes, Inner Glow) parses back to the same Definition', async (target) => {
    const enchanted = extendDefinition(await loadStart('pine/enchanted'), { materials: { innerGlow: { leaf: 1.65, veins: 0.4 } } });
    expect(enchanted.season.leafPalettes?.length).toBeGreaterThan(0);
    const snippet = plantCodeSnippet({ ...state, definition: enchanted }, target);
    expect(parseDefinition(inlinedDefinition(snippet))).toEqual(enchanted);
  });

  it('three.js: a Shrub uses createPlant with the current Seed, Growth and Season (ADR 0038)', async () => {
    const rose = await loadStart('rugosa-rose/low-poly');
    const snippet = plantCodeSnippet({ ...state, definition: rose }, 'three');
    expect(snippet).toContain("import { createPlant, type PlantDefinitionInput } from '@casmo/tree.js';");
    expect(snippet).toContain('const plant = createPlant(definition, { seed: 7, growth: 0.8, season: 0.65 });');
    expect(snippet).toContain('scene.add(plant);');
    expect(snippet).not.toContain('createTree');
    expect(parseDefinition(inlinedDefinition(snippet))).toEqual(rose);
  });

  it('React: a Shrub is a <Plant definition>', async () => {
    const rose = await loadStart('rugosa-rose/low-poly');
    const snippet = plantCodeSnippet({ ...state, definition: rose }, 'react');
    expect(snippet).toContain("import { Plant } from '@casmo/tree.js/react';");
    expect(snippet).toContain('<Plant definition={definition} seed={7} growth={0.8} season={0.65} />');
    expect(snippet).not.toContain('<Tree');
  });
});
