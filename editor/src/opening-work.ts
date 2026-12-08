// The work the Tree Editor opens with: the autosave, or the URL's `?start=` (a deep link from the
// Tree Site). A deep link never silently replaces edited work: when the autosave differs from a
// fresh start of its source (or is an imported file), `confirm` asks "Replace your current work
// with <Species> / <Style>?" first. Seed, Growth and Season are not edits: they are not the Definition.
import { parseDefinition, styleLabel, type PlantDefinition } from '@casmo/tree.js';
import { SPECIES_BY_NAME } from '@casmo/tree.js/species';
import { DEFAULT_START, habitOfStart, loadStart, parseStartId } from './starts';
import type { EditorStoreInit } from './store';

export interface OpeningWork {
  initialState: EditorStoreInit;
  /** 'start': a starting point (the URL's, else the default); 'autosave': the saved work. */
  openedFrom: 'start' | 'autosave';
}

export interface OpeningWorkOptions {
  /** The URL's `?start=` value, null when absent. */
  start: string | null;
  /** The autosaved work, null when there is none. */
  saved: EditorStoreInit | null;
  /** Asks whether to replace the edited work with the start labelled `label`; true = Replace. */
  confirm: (label: string) => Promise<boolean>;
}

/** "<Species> / <Style>" of a start id, e.g. "Oak / Realistic" or "Generic conifer / Low-poly". */
export function startLabel(id: string): string {
  const start = parseStartId(id);
  if (!start) return id;
  const tree = start.tree.kind === 'species' ? SPECIES_BY_NAME[start.tree.id].name : `Generic ${start.tree.form}`;
  return `${tree} / ${styleLabel(start.style)}`;
}

/** JSON with sorted keys, so two Definitions compare by content. */
function canonical(definition: PlantDefinition): string {
  return JSON.stringify(parseDefinition(definition), (_key, value: unknown) =>
    value && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : value,
  );
}

/** True when the saved work differs from a fresh start of its source (an imported file always does). */
async function isEdited(saved: Pick<EditorStoreInit, 'definition' | 'source'>): Promise<boolean> {
  const source = saved.source && parseStartId(saved.source);
  if (!source) return true;
  return canonical(saved.definition) !== canonical(await loadStart(source.id));
}

export async function openingWork({ start, saved, confirm }: OpeningWorkOptions): Promise<OpeningWork> {
  if (start === null && saved) return { initialState: saved, openedFrom: 'autosave' };
  const id = start ?? DEFAULT_START;
  const definition = await loadStart(id); // throws for an unknown start, before asking
  if (start !== null && saved && (await isEdited(saved)) && !(await confirm(startLabel(id)))) return { initialState: saved, openedFrom: 'autosave' };
  return { initialState: { definition, source: parseStartId(id)?.id ?? id }, openedFrom: 'start' };
}

export interface MayStartOptions {
  /** The work in the editor. */
  current: Pick<EditorStoreInit, 'definition' | 'source'>;
  /** The start picked in the Start picker. */
  start: string;
  /** Asks whether to replace the edited work with the start labelled `label`; true = Replace. */
  confirm: (label: string) => Promise<boolean>;
}

/**
 * Whether a start picked in the Start picker may replace the current work. A start of another Habit over
 * edited work asks first through the replace dialog (ADR 0038): a design is never converted between Habits,
 * so it would be gone. A start of the same Habit replaces it at once (undo brings it back).
 */
export async function mayStart({ current, start, confirm }: MayStartOptions): Promise<boolean> {
  const picked = parseStartId(start);
  if (!picked || habitOfStart(picked) === current.definition.habit) return true;
  return !(await isEdited(current)) || confirm(startLabel(start));
}
