// The Species Page (/trees/<species-id>/): its title, facts, pre-rendered image and code snippet.
// Pure: used at build time to prerender every Species Page (species-page-build.ts) and in the
// browser to show the page in the current Style and Seed (species-page-main.ts, later the Viewer).
import type { BarkType, FruitType, SpeciesDefinition, StyleName, TreeForm } from '@casmo/tree.js';
import { speciesNames, type SpeciesName, type SpeciesNameOf, type TreeSpeciesDefinition } from '@casmo/tree.js/species';
import { leafTypeLabel } from './catalogue-view';

/** The Seed a Species Page starts with: the one its pre-rendered images were made with (`npm run gallery`). */
export const SPECIES_PAGE_SEED = 1;

/** What a Species Page shows in a given Style and Seed. */
export interface SpeciesShown {
  species: SpeciesName;
  style: StyleName;
  seed: number;
}

/** Id of a Species the site shows. */
export type TreeSpeciesName = SpeciesNameOf<'tree'>;

/** Ids of the Species the site shows, sorted: the tree Species (Tree-only until the site shows Climbers). */
export const TREE_SPECIES_NAMES: readonly TreeSpeciesName[] = speciesNames('tree');

const isSpeciesName = (value: string | undefined): value is TreeSpeciesName => value !== undefined && (TREE_SPECIES_NAMES as readonly string[]).includes(value);

/** `value` (a page's data-species) as the id of a Species the site shows; throws for anything else. */
export function parseSpeciesName(value: string | undefined): TreeSpeciesName {
  if (isSpeciesName(value)) return value;
  throw new Error(`Unknown Species "${value}"`);
}

/** One fact about a Species, e.g. `{ label: 'Leaf Type', value: 'Lobed' }`. */
export interface SpeciesFact {
  label: string;
  value: string;
}

const FORM_LABELS: Record<TreeForm, string> = { broadleaf: 'Broadleaf', conifer: 'Conifer' };
const capitalise = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const barkTypeLabel = (type: BarkType) => capitalise(type);
const fruitTypeLabel = (type: FruitType | undefined) => (type === undefined ? 'None' : capitalise(type));

/** The page title: English name, Scientific Name and the site. */
export function speciesTitle(species: SpeciesDefinition): string {
  return species.scientificName ? `${species.name} (${species.scientificName}) - tree.js` : `${species.name} - tree.js`;
}

/** The facts: Form, Leaf Type, Bark Type and Fruit Type ('None' without Fruit). */
export function speciesFacts(species: TreeSpeciesDefinition): SpeciesFact[] {
  return [
    { label: 'Form', value: FORM_LABELS[species.form] },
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

/** Code that creates this Species in this Style and Seed, through the library's public entry points. */
export function speciesSnippet({ species, style, seed }: SpeciesShown): string {
  const speciesName = camelCase(species);
  const styleName = camelCase(style);
  return [
    "import { createTree } from '@casmo/tree.js';",
    `import { ${speciesName} } from '@casmo/tree.js/species';`,
    `import ${styleName} from '@casmo/tree.js/styles/${style}';`,
    '',
    `const tree = createTree(${styleName}.apply(${speciesName}), { seed: ${seed} });`,
    'scene.add(tree);',
  ].join('\n');
}
