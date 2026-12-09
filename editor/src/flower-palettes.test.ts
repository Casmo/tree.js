import { describe, expect, it } from 'vitest';
import { DEFAULT_FLOWER_COLOR, DEFAULT_FLOWERS, DEFAULT_SHRUB_DEFINITION, extendDefinition, type FlowerPalette } from '@casmo/tree.js';
import { addFlowerPalette, removeFlowerPalette } from './flower-palettes';
import { createEditorStore } from './store';

const white: FlowerPalette = { flowerColor: [{ t: 0, value: '#ffffff' }] };
const blue: FlowerPalette = { flowerColor: [{ t: 0, value: '#4060ff' }, { t: 0.8, value: '#806040' }] };

const setup = (palettes?: FlowerPalette[], flowerColor = [{ t: 0, value: '#ff80c0' }]) =>
  createEditorStore({
    definition: extendDefinition(DEFAULT_SHRUB_DEFINITION, { flowers: { ...DEFAULT_FLOWERS, ...(palettes ? { palettes } : {}) }, season: { flowerColor } }),
  });

describe('Flower Palette editing (in the Flowers panel)', () => {
  it('the first palette takes the Flower colour track, so the Flowers look the same', () => {
    const store = setup();
    addFlowerPalette(store);
    expect(store.state.definition.flowers?.palettes).toEqual([{ flowerColor: [{ t: 0, value: '#ff80c0' }] }]);
  });

  it('the first palette takes the default flower colour while the Flower colour track is absent', () => {
    const store = createEditorStore({ definition: extendDefinition(DEFAULT_SHRUB_DEFINITION, { flowers: DEFAULT_FLOWERS }) });
    addFlowerPalette(store);
    expect(store.state.definition.flowers?.palettes).toEqual([{ flowerColor: DEFAULT_FLOWER_COLOR }]);
  });

  it('a further palette starts as a copy of the last one', () => {
    const store = setup([white, blue]);
    addFlowerPalette(store);
    expect(store.state.definition.flowers?.palettes).toEqual([white, blue, blue]);
  });

  it('removing one keeps the others; removing the last puts its colours on the Flower colour track', () => {
    const store = setup([white, blue]);
    removeFlowerPalette(store, 0);
    expect(store.state.definition.flowers?.palettes).toEqual([blue]);
    removeFlowerPalette(store, 0);
    expect(store.state.definition.flowers).not.toHaveProperty('palettes');
    expect(store.state.definition.season.flowerColor).toEqual(blue.flowerColor);
  });

  it('refuses without Flowers or with no such palette', () => {
    const store = createEditorStore({ definition: DEFAULT_SHRUB_DEFINITION });
    expect(() => addFlowerPalette(store)).toThrow(/Flowers/);
    expect(() => removeFlowerPalette(setup([white]), 3)).toThrow(RangeError);
  });
});
