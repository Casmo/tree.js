// A panel for an optional Definition block (Flowers, Fruit, Crown Outline, Roots): "Add" writes the block with its defaults,
// then the block's fields and a "Remove" button are shown; "Remove" deletes the block again.
// Also the shared pieces for any optional-block control (the Ground Tint toggle uses them too).
import type { CrownOutlineDefinition, FlowersDefinition, FruitDefinition, Habit, RootsDefinition } from '@casmo/tree.js';
import { getAt } from '../definition-path';
import { errorMessage, fieldControl, setDefinitionValue } from './controls';
import type { Field } from './fields';
import type { Panel, PanelContext } from './types';

/** The optional Definition blocks that get their own Add/Remove panel, by panel key, with their Definition path and fields. */
interface OptionalBlocks {
  flowers: { path: 'flowers'; block: FlowersDefinition };
  fruit: { path: 'fruit'; block: FruitDefinition };
  'crown-outline': { path: 'tree.crownOutline'; block: CrownOutlineDefinition };
  roots: { path: 'tree.roots'; block: RootsDefinition };
}
export type OptionalBlockKey = keyof OptionalBlocks;

/** Runs an edit and reports its error in the status line (or clears the status line on success). */
export function reportEdit(context: PanelContext, change: () => void): void {
  try {
    change();
    context.report(null);
  } catch (error) {
    context.report(errorMessage(error));
  }
}

/**
 * Follows a value read from the store (e.g. whether an optional block is present, or how many entries a
 * list has): `sync` runs now and on every store change; `rebuild` runs only when the value changes (and
 * once at the start).
 */
export function followValue<T>(
  context: PanelContext,
  read: () => T,
  rebuild: (value: T) => void,
  sync: (value: T) => void = () => {},
): void {
  let shown: { value: T } | null = null;
  const update = (): void => {
    const value = read();
    sync(value);
    if (shown && value === shown.value) return;
    shown = { value };
    rebuild(value);
  };
  context.store.subscribe(update);
  update();
}

interface BlockPanelOptions<K extends OptionalBlockKey> {
  /** The panel id and the button ids (`add-<key>`, `remove-<key>`). */
  key: K;
  /** The block's path in the Definition, e.g. `tree.roots` (a Habit Block's own block). */
  path: OptionalBlocks[K]['path'];
  title: string;
  fields: Field[];
  defaults: OptionalBlocks[K]['block'];
  /** Shown while the Definition has no such block. */
  hint: string;
  /** The Habits that have the block (absent: every Habit). */
  habits?: readonly Habit[];
  /** More controls shown after the fields while the block is present. */
  extra?: (context: PanelContext) => HTMLElement[];
}

export function blockPanel<K extends OptionalBlockKey>({ key, path, title, fields, defaults, hint, habits, extra }: BlockPanelOptions<K>): Panel {
  return {
    id: key,
    title,
    ...(habits ? { habits } : {}),
    render(context) {
      const { store } = context;
      const root = document.createElement('div');
      const button = (id: string, text: string, onClick: () => void): HTMLButtonElement => {
        const element = document.createElement('button');
        element.type = 'button';
        element.id = id;
        element.textContent = text;
        element.addEventListener('click', () => reportEdit(context, onClick));
        return element;
      };

      followValue(
        context,
        () => getAt(store.state.definition, path) !== undefined,
        (present) => {
          if (!present) {
            const text = document.createElement('p');
            text.className = 'hint';
            text.textContent = hint;
            root.replaceChildren(text, button(`add-${key}`, `Add ${title}`, () => setDefinitionValue(store, path, { ...defaults })));
            return;
          }
          root.replaceChildren(
            ...fields.map((field) => fieldControl(context, field)),
            ...(extra?.(context) ?? []),
            button(`remove-${key}`, `Remove ${title}`, () => setDefinitionValue(store, path, undefined)),
          );
        },
      );
      return root;
    },
  };
}
