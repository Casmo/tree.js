// Flower Palettes (`flowers.palettes`) in the editor: adding and removing a palette, each one store
// change (one undoable step). As with Leaf Palettes, adding the first palette and removing the last keep
// the colours on show: the first copies the Flower colour track, the last one's colours go back to it.
// Keyframe edits are plain path edits (`flowers.palettes.<i>.flowerColor...`).
import { DEFAULT_FLOWER_COLOR, type FlowerPalette } from '@casmo/tree.js';
import { setAt } from './definition-path';
import type { EditorStore } from './store';

const copy = (palette: FlowerPalette): FlowerPalette => ({ flowerColor: palette.flowerColor.map((key) => ({ ...key })) });

const flowersOf = (store: EditorStore) => {
  const { flowers } = store.state.definition;
  if (!flowers) throw new Error('Add Flowers first: Flower Palettes are part of the Flowers');
  return flowers;
};

/** Adds a palette: a copy of the last one, or (the first) the Flower colour track. */
export function addFlowerPalette(store: EditorStore): void {
  const palettes = flowersOf(store).palettes ?? [];
  const next = palettes.at(-1) ?? { flowerColor: store.state.definition.season.flowerColor ?? DEFAULT_FLOWER_COLOR };
  store.set({ definition: setAt(store.state.definition, 'flowers.palettes', [...palettes.map(copy), copy(next)]) });
}

/** Removes palette `index`; removing the last one removes the field and puts its colours on the Flower colour track. */
export function removeFlowerPalette(store: EditorStore, index: number): void {
  const flowers = flowersOf(store);
  const palettes = flowers.palettes ?? [];
  const removed = palettes[index];
  if (!removed) throw new RangeError(`No Flower Palette ${index}`);
  const rest = palettes.filter((_, i) => i !== index);
  if (rest.length > 0) {
    store.set({ definition: setAt(store.state.definition, 'flowers.palettes', rest.map(copy)) });
    return;
  }
  const withoutPalettes = { ...flowers };
  delete withoutPalettes.palettes;
  const definition = { ...store.state.definition, flowers: withoutPalettes, season: { ...store.state.definition.season, flowerColor: copy(removed).flowerColor } };
  store.set({ definition });
}
