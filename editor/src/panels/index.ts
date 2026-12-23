// The sidebar, top to bottom. A panel with `habits` shows only for those Habits (ADR 0038): the others
// are hidden, not greyed out.
import type { Habit } from '@casmo/tree.js';
import { branchesPanel } from './branches-panel';
import { climberPanel } from './climber-panel';
import { effectsPanel } from './effects-panel';
import { exportPanel } from './export-panel';
import { flowersPanel } from './flowers-panel';
import { hostPanel } from './host-panel';
import { fruitPanel } from './fruit-panel';
import { leavesPanel, materialsPanel, treePanel, trunkPanel, variationPanel } from './parameter-panels';
import { previewPanel } from './preview-panel';
import { crownOutlinePanel } from './crown-outline-panel';
import { rootsPanel } from './roots-panel';
import { sculptPanel } from './sculpt-panel';
import { seasonPanel } from './season-panel';
import { startPanel } from './start-panel';
import { stemsPanel } from './stems-panel';
import type { Panel } from './types';
import { windPanel } from './wind-panel';

export type { Panel, PanelContext } from './types';

export const PANELS: Panel[] = [
  startPanel,
  previewPanel,
  hostPanel,
  sculptPanel,
  effectsPanel,
  treePanel,
  trunkPanel,
  stemsPanel,
  climberPanel,
  rootsPanel,
  branchesPanel,
  crownOutlinePanel,
  leavesPanel,
  flowersPanel,
  fruitPanel,
  materialsPanel,
  seasonPanel,
  windPanel,
  variationPanel,
  exportPanel,
];

/** Whether `panel` shows while the editor designs a Plant of `habit`. */
export const panelShown = (panel: Panel, habit: Habit): boolean => panel.habits?.includes(habit) ?? true;
