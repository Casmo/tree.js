// "Open in Editor": the Tree Editor link for what a visitor is looking at. It carries the Species,
// Style, Seed, Growth and Season; Time of Day, Wind, Fruit and Snow Cover stay behind because the
// Tree Editor has no such parameters. Pure: used by the Species Page (button and E key) and the
// Catalogue cards.
import type { ViewerState } from './viewer-state';

/** What the Tree Editor can start from. */
export type EditorStart = Pick<ViewerState, 'species' | 'style' | 'seed' | 'growth' | 'season'>;

/** A slider value for the URL: at most 3 decimals, no trailing zeros. */
const decimal = (value: number) => String(Math.round(value * 1000) / 1000);

/** `editor/?start=<species>/<style>&seed=&growth=&season=`, relative to the page via `root` (the site root, e.g. '../../'). */
export function editorLink(start: EditorStart, root: string): string {
  return `${root}editor/?start=${start.species}/${start.style}&seed=${start.seed}&growth=${decimal(start.growth)}&season=${decimal(start.season)}`;
}

/** The parts of a keydown the E shortcut looks at (a KeyboardEvent fits). */
export interface ShortcutKey {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  repeat?: boolean;
  defaultPrevented?: boolean;
  target: unknown;
}

/** Inputs that take no typed text: E on them still opens the Tree Editor. */
const NON_TEXT_INPUTS = new Set(['range', 'checkbox', 'radio', 'button', 'submit', 'reset', 'color', 'file', 'image']);

/** Whether `target` is somewhere the visitor types text (a text input, textarea or editable element). */
function isTextField(target: unknown): boolean {
  const element = target as { tagName?: string; type?: string; isContentEditable?: boolean } | null;
  if (!element || typeof element.tagName !== 'string') return false;
  const tag = element.tagName.toUpperCase();
  if (tag === 'TEXTAREA' || element.isContentEditable === true) return true;
  return tag === 'INPUT' && !NON_TEXT_INPUTS.has((element.type ?? 'text').toLowerCase());
}

/** Whether a keydown is the Species Page's E shortcut: E without modifiers, not held, not while typing in a text field. */
export function isEditorShortcut(event: ShortcutKey): boolean {
  return (
    event.key.toLowerCase() === 'e' &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.altKey &&
    !event.repeat &&
    !event.defaultPrevented &&
    !isTextField(event.target)
  );
}
