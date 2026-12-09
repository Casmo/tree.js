// The Species Page (/plants/<species-id>/): its title, facts, pre-rendered image and code snippet.
// Pure: used at build time to prerender every Species Page (species-page-build.ts) and in the
// browser to show the page in the current Style and Seed (species-page-main.ts, later the Viewer).
import type { BarkType, ClimbingWay, FruitType, Habit, SpeciesDefinition, StyleName, TreeForm } from '@casmo/tree.js';
import { SPECIES_NAMES, type SpeciesName } from '@casmo/tree.js/species';
import { leafTypeLabel } from './catalogue-view';

/** The Seed a Species Page starts with: the one its pre-rendered images were made with (`npm run gallery`). */
export const SPECIES_PAGE_SEED = 1;

/** What a Species Page shows in a given Style and Seed. */
export interface SpeciesShown {
  species: SpeciesName;
  /** The Species' Habit (a Climber's snippet gives it a Host). */
  habit: Habit;
  style: StyleName;
  seed: number;
}

const isSpeciesName = (value: string | undefined): value is SpeciesName => value !== undefined && (SPECIES_NAMES as readonly string[]).includes(value);

/** `value` (a page's data-species) as a Species id; throws for anything else. */
export function parseSpeciesName(value: string | undefined): SpeciesName {
  if (isSpeciesName(value)) return value;
  throw new Error(`Unknown Species "${value}"`);
}

/** One fact about a Species, e.g. `{ label: 'Leaf Type', value: 'Lobed' }`. */
export interface SpeciesFact {
  label: string;
  value: string;
}

const FORM_LABELS: Record<TreeForm, string> = { broadleaf: 'Broadleaf', conifer: 'Conifer' };
const CLIMBING_WAY_LABELS: Record<ClimbingWay, string> = { cling: 'Clings', twine: 'Twines', scramble: 'Scrambles' };
const capitalise = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const barkTypeLabel = (type: BarkType) => capitalise(type);
const fruitTypeLabel = (type: FruitType | undefined) => (type === undefined ? 'None' : capitalise(type));

/** The page title: English name, Scientific Name and the site. */
export function speciesTitle(species: SpeciesDefinition): string {
  return species.scientificName ? `${species.name} (${species.scientificName}) - tree.js` : `${species.name} - tree.js`;
}

/** The first fact: a Tree's Form, how a Climber climbs (clings, twines or scrambles), or a Shrub's Habit. */
function habitFact(species: SpeciesDefinition): SpeciesFact {
  switch (species.habit) {
    case 'tree':
      return { label: 'Form', value: FORM_LABELS[species.form] };
    case 'climber':
      return { label: 'How it climbs', value: CLIMBING_WAY_LABELS[species.climber.climbs] };
    case 'shrub':
      return { label: 'Habit', value: 'Shrub' };
  }
}

/** The facts: Form (a Tree's; how a Climber climbs; a Shrub's Habit), Leaf Type, Bark Type and Fruit Type ('None' without Fruit). */
export function speciesFacts(species: SpeciesDefinition): SpeciesFact[] {
  return [
    habitFact(species),
    { label: 'Leaf Type', value: leafTypeLabel(species.foliage.type) },
    { label: 'Bark Type', value: barkTypeLabel(species.bark.type) },
    { label: 'Fruit Type', value: fruitTypeLabel(species.fruit?.type) },
  ];
}

/** Path of the Species' pre-rendered image in a Style, relative to its Species Page (the Catalogue's thumbnails). */
export function speciesImagePath(id: SpeciesName, style: StyleName): string {
  return `../thumbnails/${id}-${style}.jpg`;
}

/** Kebab-case -> camelCase, the way the library names its exports ('douglas-fir' -> 'douglasFir'). */
const camelCase = (id: string) => id.replace(/-([a-z0-9])/g, (_, c: string) => c.toUpperCase());

/**
 * Code that creates this Species in this Style and Seed, through the library's public entry points. A Climber's
 * grows over the app's own `wall` (the Viewer's Demo Hosts live in the site, not the library).
 */
export function speciesSnippet({ species, habit, style, seed }: SpeciesShown): string {
  const speciesName = camelCase(species);
  const styleName = camelCase(style);
  if (habit === 'climber') {
    return [
      "import { createPlant } from '@casmo/tree.js';",
      `import { ${speciesName} } from '@casmo/tree.js/species';`,
      `import ${styleName} from '@casmo/tree.js/styles/${style}';`,
      '',
      '// A Climber grows over a Host: any meshes in your scene, here a wall (with the Climber at its foot).',
      `const climber = createPlant(${styleName}.apply(${speciesName}), { seed: ${seed}, host: { objects: [wall] } });`,
      'scene.add(climber);',
    ].join('\n');
  }
  return [
    "import { createTree } from '@casmo/tree.js';",
    `import { ${speciesName} } from '@casmo/tree.js/species';`,
    `import ${styleName} from '@casmo/tree.js/styles/${style}';`,
    '',
    `const tree = createTree(${styleName}.apply(${speciesName}), { seed: ${seed} });`,
    'scene.add(tree);',
  ].join('\n');
}
