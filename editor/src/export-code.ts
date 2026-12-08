// "Copy code": a self-contained snippet with the full Definition inline (not a Style reference, so it
// keeps growing the same plant when the library's Style mapping changes) and the preview's Seed,
// Growth and Season. A Tree keeps the `createTree` / `<Tree>` shortcut; every other Habit uses
// `createPlant` / `<Plant>` (ADR 0038). The runtime options a Climber adds (host, mode, reach) join the
// options object here.
import type { PlantDefinition } from '@casmo/tree.js';

export type CodeTarget = 'three' | 'react';

export interface CodeSnippetState {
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

/** A ready-to-paste snippet for vanilla three.js (`createTree`/`createPlant`) or React Three Fiber (`<Tree>`/`<Plant>`). */
export function plantCodeSnippet(state: CodeSnippetState, target: CodeTarget): string {
  const { seed, growth, season } = state;
  const { create, component, variable, fn } = names(state.definition);
  const constant = `const definition = ${definitionLiteral(state.definition)} satisfies PlantDefinitionInput;`;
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
