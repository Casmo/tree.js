// "Copy code": a self-contained snippet with the full Definition inline (not a Style reference, so it
// keeps growing the same plant when the library's Style mapping changes) and the preview's Seed,
// Growth and Season. A Tree keeps the `createTree` / `<Tree>` shortcut; every other Habit uses
// `createPlant` / `<Plant>` (ADR 0038). A Climber adds its runtime options: a host snippet for its Preview
// Host, its Climber Mode and Reach limit (never part of the Definition); React makes it with createPlant too,
// as `<Plant>` takes no Host.
import type { PlantDefinition } from '@casmo/tree.js';
import type { EditorState } from './store';

export type CodeTarget = 'three' | 'react';

export interface CodeSnippetState extends Partial<Pick<EditorState, 'previewHost' | 'climberMode' | 'reach' | 'followHostSeason'>> {
  definition: PlantDefinition;
  seed: number;
  growth: number;
  season: number;
}

/** The Definition as a TypeScript object literal: JSON with identifier keys unquoted. */
function definitionLiteral(definition: PlantDefinition): string {
  // Anchored at a line start and followed by `":`, so only keys match (strings in arrays never do).
  return JSON.stringify(definition, null, 2).replace(/^(\s*)"([A-Za-z_$][\w$]*)":/gm, '$1$2:');
}

/** The names a snippet uses: the Tree shortcuts for a Tree, the Plant names for any other Habit. */
function names(definition: PlantDefinition) {
  return definition.habit === 'tree'
    ? { create: 'createTree', component: 'Tree', variable: 'tree', fn: 'MyTree' }
    : { create: 'createPlant', component: 'Plant', variable: 'plant', fn: 'MyPlant' };
}

/** A Climber's host snippet (three.js): the lines that make `host`, and the imports they need; null = no Host. */
function hostSnippet(state: CodeSnippetState): { lines: string[]; imports: string[]; three: string[] } | null {
  switch (state.previewHost ?? 'wall') {
    case 'none':
      return null;
    case 'tree':
      return {
        imports: [],
        three: [],
        lines: [
          '// The Host: a tree.js Tree in your scene (previewed on a Catalogue Oak). The Climber Rides it: it sways,',
          '// grows' + (state.followHostSeason === false ? ' with it.' : ' and changes Season with it.') + ' Its Rooting Point (the Climber\'s position) is at the trunk\'s foot.',
          'const host: Host = { objects: [tree] };',
        ],
      };
    case 'gltf':
      return {
        imports: ['attachmentPointsFrom'],
        three: ["import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';"],
        lines: [
          '// The Host: your model (previewed in the Tree Editor), with its attach_* empties as Attachment Points.',
          "const model = await new GLTFLoader().loadAsync('my-host.glb');",
          'scene.add(model.scene);',
          'const host: Host = { objects: [model.scene], points: attachmentPointsFrom(model.scene) };',
        ],
      };
    case 'wall':
    case 'trellis': {
      const name = state.previewHost === 'trellis' ? 'trellis' : 'wall';
      return {
        imports: [],
        three: [],
        lines: [
          `// The Host: what the Climber grows over, given at runtime (previewed on the Tree Editor's ${name === 'wall' ? 'Wall' : 'Trellis'}).`,
          `// Your own ${name} (any three.js objects), around the Climber's Rooting Point: its position.`,
          `const host: Host = { objects: [${name}] };`,
        ],
      };
    }
  }
}

/** The createPlant options object of a snippet. */
function optionsLiteral(state: CodeSnippetState, host: boolean): string {
  const { seed, growth, season } = state;
  const options = [`seed: ${seed}`, `growth: ${growth}`];
  // On a Tree it follows the Tree's Season, unless that is switched off.
  const followsTree = state.definition.habit === 'climber' && state.previewHost === 'tree' && state.followHostSeason !== false;
  if (!followsTree) options.push(`season: ${season}`);
  if (state.definition.habit === 'climber') {
    if (host) options.push('host');
    options.push(`mode: '${state.climberMode ?? 'auto'}'`);
    if (state.reach) options.push(`reach: ${state.reach}`);
  }
  return `{ ${options.join(', ')} }`;
}

/** The library import line: `names` and the PlantDefinitionInput type (and Host for a Climber). */
function libraryImport(names: string[], host: boolean): string {
  const types = [...(host ? ['type Host'] : []), 'type PlantDefinitionInput'];
  return `import { ${[...names.sort(), ...types].join(', ')} } from '@casmo/tree.js';`;
}

/** A ready-to-paste snippet for vanilla three.js (`createTree`/`createPlant`) or React Three Fiber (`<Tree>`/`<Plant>`). */
export function plantCodeSnippet(state: CodeSnippetState, target: CodeTarget): string {
  const { seed, growth, season } = state;
  const { create, component, variable, fn } = names(state.definition);
  const constant = `const definition = ${definitionLiteral(state.definition)} satisfies PlantDefinitionInput;`;
  if (state.definition.habit === 'climber') return climberSnippet(state, target, constant);
  if (target === 'react') {
    return [
      "import type { PlantDefinitionInput } from '@casmo/tree.js';",
      `import { ${component} } from '@casmo/tree.js/react';`,
      '',
      constant,
      '',
      '// Inside your <Canvas> (WebGPURenderer).',
      `export function ${fn}() {`,
      `  return <${component} definition={definition} seed={${seed}} growth={${growth}} season={${season}} />;`,
      '}',
      '',
    ].join('\n');
  }
  return [
    `import { ${create}, type PlantDefinitionInput } from '@casmo/tree.js';`,
    '',
    constant,
    '',
    `const ${variable} = ${create}(definition, { seed: ${seed}, growth: ${growth}, season: ${season} });`,
    `scene.add(${variable}); // your THREE.Scene, drawn by a WebGPURenderer`,
    '',
  ].join('\n');
}

/** A Climber's snippet: createPlant with its Host (a host snippet), Climber Mode and Reach limit. */
function climberSnippet(state: CodeSnippetState, target: CodeTarget, constant: string): string {
  if (target === 'react') {
    // <Plant> takes no Host: the Climber is made with createPlant on the Host the component is given.
    const hostless = state.previewHost === 'none';
    return [
      `import { useEffect, useMemo } from 'react';`,
      libraryImport(['createPlant'], !hostless),
      '',
      constant,
      '',
      '// Inside your <Canvas> (WebGPURenderer). ' + (hostless ? 'With no Host it spreads as ground cover.' : 'The Host: the three.js objects (or a tree.js Tree) it grows over.'),
      hostless ? 'export function MyPlant() {' : 'export function MyPlant({ host }: { host: Host }) {',
      `  const plant = useMemo(() => createPlant(definition, ${optionsLiteral(state, !hostless)}), [${hostless ? '' : 'host'}]);`,
      '  useEffect(() => () => plant.dispose(), [plant]);',
      '  return <primitive object={plant} />;',
      '}',
      '',
    ].join('\n');
  }
  const host = hostSnippet(state);
  return [
    ...(host?.three ?? []),
    libraryImport(['createPlant', ...(host?.imports ?? [])], host !== null),
    '',
    constant,
    '',
    ...(host ? [...host.lines, ''] : ['// No Host: it spreads over the ground as ground cover.']),
    `const plant = createPlant(definition, ${optionsLiteral(state, host !== null)});`,
    'scene.add(plant); // your THREE.Scene, drawn by a WebGPURenderer',
    '',
  ].join('\n');
}
