// "Copy code": a self-contained snippet with the full Definition inline (not a Style reference, so it
// keeps growing the same plant when the library's Style mapping changes) and the preview's Seed,
// Growth and Season. A Tree keeps the `createTree` / `<Tree>` shortcut; every other Habit uses
// `createPlant` / `<Plant>` (ADR 0038). A Climber adds its runtime options: a host snippet for its Preview
// Host, its Climber Mode and Reach limit (never part of the Definition); React makes it with createPlant too,
// as `<Plant>` takes no Host. The host snippet holds the Preview Host's Attachment Points (as a list, or the glTF
// helper call for an own glTF's untouched `attach_*` empties) and the Clear Zones (invisible boxes).
import type { PlantDefinition } from '@casmo/tree.js';
import { demoHostPoints } from '../../site/src/demo-hosts';
import type { EditorClearZone, EditorPoint, EditorState, Vec3Tuple } from './store';

export type CodeTarget = 'three' | 'react';

export interface CodeSnippetState
  extends Partial<Pick<EditorState, 'previewHost' | 'climberMode' | 'reach' | 'followHostSeason' | 'points' | 'clearZones'>> {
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

const number = (n: number): string => String(Math.round(n * 1000) / 1000 || 0);
const vector = (v: Vec3Tuple): string => `[${v.map(number).join(', ')}]`;
/** A string literal: single quotes unless the text has one. */
const quoted = (text: string): string => (text.includes("'") ? JSON.stringify(text) : `'${text}'`);

/** The Preview Host's Attachment Points as written out: the edited ones, else what the Host brings (null: the glTF's own). */
function pointsOf(state: CodeSnippetState): readonly EditorPoint[] | null {
  if (state.points) return state.points;
  const kind = state.previewHost ?? 'wall';
  return kind === 'wall' || kind === 'trellis' ? demoHostPoints(kind) : kind === 'gltf' ? null : [];
}

/** The `host` object literal: its objects (an expression, or none), points and Clear Zones. */
function hostLiteral(objects: string | null, points: readonly EditorPoint[] | string, zones: readonly EditorClearZone[]): string[] {
  const fields: string[][] = [];
  if (objects) fields.push([`objects: [${objects}]`]);
  if (typeof points === 'string') fields.push([`points: ${points}`]);
  else if (points.length > 0) {
    fields.push([
      '// Attachment Points: named places that attract nearby Strands to cling there.',
      'points: [',
      ...points.map((point) => `  { name: ${quoted(point.name)}, position: ${vector(point.position)} },`),
      ']',
    ]);
  }
  if (zones.length > 0) {
    fields.push([
      '// Clear Zones: the Strands stop where they would enter one, as if pruned.',
      `clear: [${zones.map((zone) => `clearZone(${vector(zone.position)}, ${vector(zone.size)})`).join(', ')}]`,
    ]);
  }
  if (fields.every((lines) => lines.length === 1)) return [`const host: Host = { ${fields.map(([line]) => line).join(', ')} };`];
  return ['const host: Host = {', ...fields.flatMap((lines) => lines.map((line, i) => `  ${line}${i === lines.length - 1 ? ',' : ''}`)), '};'];
}

/** Makes the Clear Zone boxes of a snippet. */
const CLEAR_ZONE_HELPER = [
  '/** A Clear Zone: an invisible box in your scene, centred at `position`, of `size` (metres). */',
  'function clearZone(position: [number, number, number], size: [number, number, number]) {',
  '  const box = new THREE.Mesh(new THREE.BoxGeometry(...size));',
  '  box.position.set(...position);',
  '  box.visible = false;',
  '  scene.add(box);',
  '  return box;',
  '}',
  '',
];

/** A Climber's host snippet (three.js): the lines that make `host`, and the imports they need; null = no Host. */
function hostSnippet(state: CodeSnippetState): { lines: string[]; imports: string[]; three: string[] } | null {
  const zones = state.clearZones ?? [];
  const points = pointsOf(state);
  const helper = zones.length > 0 ? CLEAR_ZONE_HELPER : [];
  const three = zones.length > 0 ? ["import * as THREE from 'three/webgpu';"] : [];
  switch (state.previewHost ?? 'wall') {
    case 'none':
      if (points!.length === 0 && zones.length === 0) return null;
      return {
        imports: [],
        three,
        lines: [
          ...helper,
          '// The Host: no surfaces, only Attachment Points (around the Climber\'s Rooting Point, its position): the',
          '// Strands are strung through the air between them.',
          ...hostLiteral(null, points!, zones),
        ],
      };
    case 'tree':
      return {
        imports: [],
        three,
        lines: [
          ...helper,
          '// The Host: a tree.js Tree in your scene (previewed on a Catalogue Oak). The Climber Rides it: it sways,',
          '// grows' + (state.followHostSeason === false ? ' with it.' : ' and changes Season with it.') + ' Its Rooting Point (the Climber\'s position) is at the trunk\'s foot.',
          ...hostLiteral('tree', points!, zones),
        ],
      };
    case 'gltf':
      return {
        imports: points ? [] : ['attachmentPointsFrom'],
        three: ["import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';", ...three],
        lines: [
          ...helper,
          points
            ? '// The Host: your model (previewed in the Tree Editor), with the Attachment Points set in the Tree Editor.'
            : '// The Host: your model (previewed in the Tree Editor), with its attach_* empties as Attachment Points.',
          "const model = await new GLTFLoader().loadAsync('my-host.glb');",
          'scene.add(model.scene);',
          ...hostLiteral('model.scene', points ?? 'attachmentPointsFrom(model.scene)', zones),
        ],
      };
    case 'wall':
    case 'trellis': {
      const name = state.previewHost === 'trellis' ? 'trellis' : 'wall';
      return {
        imports: [],
        three,
        lines: [
          ...helper,
          `// The Host: what the Climber grows over, given at runtime (previewed on the Tree Editor's ${name === 'wall' ? 'Wall' : 'Trellis'}).`,
          `// Your own ${name} (any three.js objects), around the Climber's Rooting Point: its position.`,
          ...hostLiteral(name, points!, zones),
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
