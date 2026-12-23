// Crown Outline (ADR 0043): add or remove the Definition's `crownOutline` block and tune its size and strength.
import { DEFAULT_CROWN_OUTLINE } from '@casmo/tree.js';
import { blockPanel } from './block-panel';
import { CROWN_OUTLINE_FIELDS } from './fields';

export const crownOutlinePanel = blockPanel({ key: 'crown-outline', path: 'tree.crownOutline', title: 'Crown Outline', fields: CROWN_OUTLINE_FIELDS, defaults: DEFAULT_CROWN_OUTLINE, hint: 'No Crown Outline: every branch keeps its own length.', habits: ['tree'] });
