// The Flower Palettes editor in the Flowers panel: palettes can be added and removed, and each one's flower
// colour keyframes edited. A line says which palette the current Seed picks (its colours replace the
// Flower colour track on that plant).
import { pickFlowerPalette } from '@casmo/tree.js';
import { addFlowerPalette, removeFlowerPalette } from '../flower-palettes';
import { followValue, reportEdit } from './block-panel';
import { FLOWER_PALETTES } from './fields';
import { trackEditor } from './track-editor';
import type { PanelContext } from './types';

export function flowerPalettesEditor(context: PanelContext): HTMLElement {
  const { store } = context;
  const root = document.createElement('div');
  root.className = 'flower-palettes';
  root.id = 'flower-palettes';
  const heading = document.createElement('h3');
  heading.textContent = FLOWER_PALETTES.label;
  const note = document.createElement('p');
  note.className = 'hint';
  note.id = 'flower-palettes-note';
  const list = document.createElement('div');
  const add = document.createElement('button');
  add.type = 'button';
  add.id = 'add-flower-palette';
  add.textContent = 'Add Flower Palette';
  add.addEventListener('click', () => reportEdit(context, () => addFlowerPalette(store)));
  root.append(heading, note, list, add);

  const palettes = () => store.state.definition.flowers?.palettes ?? [];
  followValue(
    context,
    // Rebuilt when the number of palettes changes; edits inside a palette update its own controls.
    () => palettes().length,
    () =>
      list.replaceChildren(
        ...palettes().map((_, i) => {
          const name = `Palette ${i + 1}`;
          const fieldset = document.createElement('fieldset');
          fieldset.className = 'flower-palette';
          fieldset.id = `flower-palette-${i}`;
          const legend = document.createElement('legend');
          const remove = document.createElement('button');
          remove.type = 'button';
          remove.className = 'remove';
          remove.id = `remove-flower-palette-${i}`;
          remove.textContent = 'Remove';
          remove.setAttribute('aria-label', `Remove Flower ${name}`);
          remove.addEventListener('click', () => reportEdit(context, () => removeFlowerPalette(store, i)));
          legend.append(name, remove);
          fieldset.append(
            legend,
            trackEditor(context, {
              path: `${FLOWER_PALETTES.path}.${i}.flowerColor`,
              id: `track-flowerPalettes-${i}`,
              label: `Flower ${name} ${FLOWER_PALETTES.flowerColor}`,
              kind: 'color',
              tName: 'Season',
              addAt: (state) => state.season,
              addHint: 'Adds a keyframe at the preview Season',
            }),
          );
          return fieldset;
        }),
      ),
    () => {
      const all = palettes();
      const picked = store.state.definition.flowers ? pickFlowerPalette(store.state.definition, store.state.seed) : null;
      note.textContent =
        all.length === 0 || !picked
          ? 'None: every plant blooms in the Flower colour track. A Seed picks one of several palettes.'
          : `Seed ${store.state.seed} picks Palette ${all.indexOf(picked) + 1} of ${all.length}; its colours replace the Flower colour track.`;
    },
  );
  return root;
}
