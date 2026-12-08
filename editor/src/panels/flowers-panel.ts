// Flowers (ADR 0026, every Habit): add or remove the Definition's `flowers` block and tune its Flower Type,
// size, count per twig and Flowering Growth, and its Flower Palettes. Their Season (amount and colour
// tracks) is in the Season Profile panel, shown while the plant has Flowers.
import { DEFAULT_FLOWERS } from '@casmo/tree.js';
import { blockPanel } from './block-panel';
import { FLOWERS_FIELDS } from './fields';
import { flowerPalettesEditor } from './flower-palettes-editor';

export const flowersPanel = blockPanel({
  key: 'flowers',
  path: 'flowers',
  title: 'Flowers',
  fields: FLOWERS_FIELDS,
  defaults: DEFAULT_FLOWERS,
  hint: 'No Flowers: the plant does not bloom.',
  extra: (context) => [flowerPalettesEditor(context)],
});
