// Starting points: a Species (or a generic Tree Form) in a Style, with the id "<species>/<style>" (also
// the editor's `?start=` value, e.g. "oak/realistic"). The generic Forms are each Style's own
// broadleaf/conifer Definitions; old "<style>/<form>" ids (e.g. "low-poly/conifer") still work.
// Climbers and Shrubs start only from a Species (ADR 0038). Species come from the collection
// (`speciesNames(habit)`), so a new Species (or a new Habit's) shows up without a change here; each Style
// is fetched with `loadStyle` (its own chunk, as for any app using the library).
import { HABITS, loadStyle, STYLE_NAMES, styleLabel, type Habit, type PlantDefinition, type StyleName, type TreeForm } from '@casmo/tree.js';
import { SPECIES_BY_NAME, SPECIES_HABITS, speciesNames, type SpeciesName } from '@casmo/tree.js/species';

const FORMS: TreeForm[] = ['broadleaf', 'conifer'];

export interface Choice {
  id: string;
  label: string;
}

/** The Start picker's Habits in order, with their group labels; a Habit the library does not grow yet is skipped. */
const HABIT_GROUPS: readonly { habit: string; label: string }[] = [
  { habit: 'tree', label: 'Trees' },
  { habit: 'climber', label: 'Climbers' },
  { habit: 'shrub', label: 'Shrubs' },
];

const isHabit = (name: string): name is Habit => (HABITS as readonly string[]).includes(name);

export interface StartGroup {
  habit: Habit;
  /** The optgroup label: "Trees: Generic", "Trees: Broadleaf", "Climbers", "Shrubs". */
  label: string;
  species: readonly Choice[];
}

const speciesChoices = (ids: readonly SpeciesName[]): Choice[] => ids.map((id) => ({ id, label: SPECIES_BY_NAME[id].name }));

/**
 * The Start picker, grouped by Habit (ADR 0038): Trees (the generic Forms first, then the collection's Trees by
 * Form), then Climbers, then Shrubs (Species only). Empty groups are left out.
 */
export const SPECIES_GROUPS: readonly StartGroup[] = HABIT_GROUPS.flatMap(({ habit, label }): StartGroup[] => {
  if (!isHabit(habit)) return [];
  if (habit !== 'tree') return [{ habit, label, species: speciesChoices(speciesNames(habit)) }];
  return [
    { habit, label: `${label}: Generic`, species: FORMS.map((form) => ({ id: form, label: `Generic ${form}` })) },
    ...FORMS.map((form) => ({
      habit,
      label: `${label}: ${form[0]!.toUpperCase()}${form.slice(1)}`,
      species: speciesChoices(speciesNames('tree').filter((id) => SPECIES_BY_NAME[id].form === form)),
    })),
  ];
}).filter((group) => group.species.length > 0);

/** The Style picker: every built-in Style. */
export const STYLE_CHOICES: readonly Choice[] = STYLE_NAMES.map((id) => ({ id, label: styleLabel(id) }));

/** What a start grows: a Species of the collection, or a Style's generic Definition of a Form. */
export type StartTree = { kind: 'species'; id: SpeciesName } | { kind: 'generic'; form: TreeForm };

export interface Start {
  /** "<species>/<style>", e.g. "oak/realistic" or "conifer/low-poly". */
  id: string;
  tree: StartTree;
  style: StyleName;
}

/** The picker value of a start's tree: the Species id or the Form. */
export const treeChoice = (tree: StartTree): string => (tree.kind === 'species' ? tree.id : tree.form);

/** The id of a start: "<species or form>/<style>". */
export const startId = (tree: StartTree, style: StyleName): string => `${treeChoice(tree)}/${style}`;

const isStyle = (name: string): name is StyleName => (STYLE_NAMES as string[]).includes(name);
const isForm = (name: string): name is TreeForm => (FORMS as string[]).includes(name);
const isSpecies = (name: string): name is SpeciesName => Object.hasOwn(SPECIES_BY_NAME, name);

/** The tree of a picker value (a Species id or a Form), null for anything else. */
function startTree(choice: string): StartTree | null {
  if (isForm(choice)) return { kind: 'generic', form: choice };
  if (isSpecies(choice)) return { kind: 'species', id: choice };
  return null;
}

export const STARTS: readonly Start[] = SPECIES_GROUPS.flatMap((group) =>
  group.species.flatMap(({ id }) => STYLE_NAMES.map((style) => ({ id: `${id}/${style}`, tree: startTree(id)!, style }))),
);

export const DEFAULT_START = 'broadleaf/low-poly';

/**
 * The tree and Style of a start id, new ("oak/realistic") or old ("low-poly/conifer"); `id` is
 * the new form. Null for anything else (e.g. an imported file name).
 */
export function parseStartId(id: string): Start | null {
  const [first = '', second = '', ...rest] = id.split('/');
  if (rest.length > 0) return null;
  const tree = startTree(first);
  if (tree && isStyle(second)) return { id, tree, style: second };
  if (isStyle(first) && isForm(second)) return { id: `${second}/${first}`, tree: { kind: 'generic', form: second }, style: first };
  return null;
}

/** The Habit a start grows: its Species', or Tree for a generic Form. */
export const habitOfStart = (start: Pick<Start, 'tree'>): Habit => (start.tree.kind === 'species' ? SPECIES_HABITS[start.tree.id] : 'tree');

/** The Definition of a starting point (a fresh copy, safe to edit). */
export async function loadStart(id: string): Promise<PlantDefinition> {
  const start = parseStartId(id);
  if (!start) throw new Error(`Unknown starting point "${id}"`);
  const style = await loadStyle(start.style);
  return start.tree.kind === 'species' ? style.apply(SPECIES_BY_NAME[start.tree.id]) : structuredClone(style[start.tree.form]);
}
