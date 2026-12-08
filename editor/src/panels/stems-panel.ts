// Stems (ADR 0027/0038): a Shrub's clump of Stems, in the place of Trunk and Roots. The Stem count range,
// Stem length, Fan and Arch and the rest of the Stems' shape, then the Crown Shape curves over a Stem's
// place in the clump (0 = centre .. 1 = edge), which shape the clump's outline. The Stems sprout staggered
// over Growth on their own (the Seed picks when).
import { STEMS_CURVES, STEMS_FIELDS } from './fields';
import { fieldControl } from './controls';
import { widestGap } from './keyframes';
import { trackEditor } from './track-editor';
import type { Panel } from './types';

/** Length multiplier as a strip colour: brown, stronger for longer Stems. */
const curveColor = (value: number): string => `rgb(107 74 43 / ${Math.round(Math.min(1, value / 2) * 100)}%)`;

export const stemsPanel: Panel = {
  id: 'stems',
  title: 'Stems',
  habits: ['shrub'],
  render(context) {
    const root = document.createElement('div');
    const sprouting = document.createElement('p');
    sprouting.className = 'hint';
    sprouting.textContent = 'The Stems sprout one after another over Growth (the Seed picks when each one starts).';
    const outline = document.createElement('div');
    outline.className = 'crown-shape';
    const heading = document.createElement('h3');
    heading.textContent = 'Clump outline (Crown Shape)';
    outline.append(
      heading,
      ...STEMS_CURVES.map((curve) =>
        trackEditor(context, {
          path: `shrub.stems.${curve.key}`,
          id: `curve-stems-${curve.key}`,
          label: curve.label,
          kind: 'number',
          min: curve.min,
          max: curve.max,
          absent: curve.absent,
          resetText: 'Flat',
          tName: 'place in the clump',
          addAt: (_, track) => widestGap(track),
          addHint: 'Adds a keyframe where the curve has most room (0 = centre of the clump .. 1 = edge)',
          numberColor: curveColor,
        }),
      ),
    );
    root.append(...STEMS_FIELDS.map((field) => fieldControl(context, field)), sprouting, outline);
    return root;
  },
};
