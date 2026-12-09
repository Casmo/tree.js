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

  describe('a Climber: createPlant with its Host and runtime options (ADR 0038)', () => {
    const climber = async (session: object = {}) => ({ ...state, definition: await loadStart('common-ivy/low-poly'), previewHost: 'wall' as const, climberMode: 'auto' as const, reach: null, followHostSeason: true, ...session });

    it('three.js: a host snippet for the Wall or Trellis, and the Climber Mode and Reach limit', async () => {
      const snippet = plantCodeSnippet(await climber({ climberMode: 'trail', reach: 2.5 }), 'three');
      expect(snippet).toContain("import { createPlant, type Host, type PlantDefinitionInput } from '@casmo/tree.js';");
      expect(snippet).toMatch(/^const host: Host = \{\n {2}objects: \[wall\],\n/m);
      expect(snippet).toContain("const plant = createPlant(definition, { seed: 7, growth: 0.8, season: 0.65, host, mode: 'trail', reach: 2.5 });");
      expect(parseDefinition(inlinedDefinition(snippet))).toEqual((await climber()).definition);
      const trellis = plantCodeSnippet(await climber({ previewHost: 'trellis' }), 'three');
      expect(trellis).toMatch(/^const host: Host = \{\n {2}objects: \[trellis\],\n/m);
      expect(trellis).toContain("createPlant(definition, { seed: 7, growth: 0.8, season: 0.65, host, mode: 'auto' });");
    });

    it('three.js: on a Tree it follows the Tree\'s Season unless that is off', async () => {
      const follows = plantCodeSnippet(await climber({ previewHost: 'tree' }), 'three');
      expect(follows).toMatch(/^const host: Host = \{ objects: \[tree\] \};/m);
      expect(follows).toContain("createPlant(definition, { seed: 7, growth: 0.8, host, mode: 'auto' });");
      const own = plantCodeSnippet(await climber({ previewHost: 'tree', followHostSeason: false }), 'three');
      expect(own).toContain("createPlant(definition, { seed: 7, growth: 0.8, season: 0.65, host, mode: 'auto' });");
    });

    it('three.js: without a Host it is ground cover, and an own glTF comes with its attach_* Attachment Points', async () => {
      const none = plantCodeSnippet(await climber({ previewHost: 'none' }), 'three');
      expect(none).not.toContain('host');
      expect(none).toContain("createPlant(definition, { seed: 7, growth: 0.8, season: 0.65, mode: 'auto' });");
      const gltf = plantCodeSnippet(await climber({ previewHost: 'gltf' }), 'three');
      expect(gltf).toContain("import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';");
      expect(gltf).toContain("import { attachmentPointsFrom, createPlant, type Host, type PlantDefinitionInput } from '@casmo/tree.js';");
      expect(gltf).toContain('const host: Host = { objects: [model.scene], points: attachmentPointsFrom(model.scene) };');
    });

    it("three.js: the Host's Attachment Points (the Demo Host's presets until edited) and Clear Zones", async () => {
      const presets = plantCodeSnippet(await climber(), 'three');
      expect(presets).toContain('  objects: [wall],');
      expect(presets).toContain("    { name: 'top-1', position: [-1.2, 1.8, -0.1] },");
      expect(presets).toContain("    { name: 'top-3', position: [0, 1.8, -0.1] },");
      expect(presets).not.toContain('clear');
      const edited = plantCodeSnippet(
        await climber({
          points: [{ name: "Tom's nail", position: [0.12345, 1.2, -0.1] }],
          clearZones: [{ position: [0, 1, -0.05], size: [0.6, 0.8, 0.4] }],
        }),
        'three',
      );
      expect(edited).toContain("import * as THREE from 'three/webgpu';");
      expect(edited).toContain(`    { name: "Tom's nail", position: [0.123, 1.2, -0.1] },`);
      expect(edited).not.toContain("'top-1'");
      expect(edited).toContain('  clear: [clearZone([0, 1, -0.05], [0.6, 0.8, 0.4])],');
      expect(edited).toMatch(/^function clearZone\(position: \[number, number, number\], size: \[number, number, number\]\)/m);
      // No points at all: none written.
      expect(plantCodeSnippet(await climber({ points: [] }), 'three')).toMatch(/^const host: Host = \{ objects: \[wall\] \};/m);
      // On None, points alone make a Host: Strands strung through the air between them.
      const strung = plantCodeSnippet(await climber({ previewHost: 'none', points: [{ name: 'post', position: [1, 2, 0] }] }), 'three');
      expect(strung).toContain("    { name: 'post', position: [1, 2, 0] },");
      expect(strung).not.toContain('objects');
      expect(strung).toContain("createPlant(definition, { seed: 7, growth: 0.8, season: 0.65, host, mode: 'auto' });");
      // An own glTF's edited points are written out instead of the helper call.
      const gltf = plantCodeSnippet(await climber({ previewHost: 'gltf', points: [{ name: 'top', position: [0.5, 2, -0.1] }] }), 'three');
      expect(gltf).not.toContain('attachmentPointsFrom');
      expect(gltf).toContain("    { name: 'top', position: [0.5, 2, -0.1] },");
    });

    it('React: the Climber made with createPlant on the Host given as a prop', async () => {
      const snippet = plantCodeSnippet(await climber({ reach: 3 }), 'react');
      expect(snippet).toContain("import { createPlant, type Host, type PlantDefinitionInput } from '@casmo/tree.js';");
      expect(snippet).toContain('export function MyPlant({ host }: { host: Host }) {');
      expect(snippet).toContain("createPlant(definition, { seed: 7, growth: 0.8, season: 0.65, host, mode: 'auto', reach: 3 })");
      expect(snippet).toContain('<primitive object={plant} />');
      expect(parseDefinition(inlinedDefinition(snippet))).toEqual((await climber()).definition);
    });
  });
});
