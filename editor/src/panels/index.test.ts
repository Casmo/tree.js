import { describe, expect, it } from 'vitest';
import { PANELS, panelShown } from './index';

const shown = (habit: 'tree' | 'climber' | 'shrub'): string[] => PANELS.filter((panel) => panelShown(panel, habit)).map((panel) => panel.id);

describe('the sidebar shows only the panels a Habit has (ADR 0038)', () => {
  it('a Tree: Trunk (with Root Flare), Roots and branch levels, no Stems', () => {
    expect(shown('tree')).toEqual(expect.arrayContaining(['trunk', 'roots', 'branches', 'leaves', 'flowers', 'fruit', 'season']));
    expect(shown('tree')).not.toContain('stems');
  });

  it('a Shrub: Stems and branch levels, no Trunk or Roots', () => {
    expect(shown('shrub')).toEqual(expect.arrayContaining(['stems', 'branches', 'leaves', 'flowers', 'fruit', 'season']));
    expect(shown('shrub')).not.toContain('trunk');
    expect(shown('shrub')).not.toContain('roots');
  });

  it('a Climber: the Climber panel, no Trunk, Roots, Stems or branch levels (and no branch Sculpt tools)', () => {
    expect(shown('climber')).toEqual(expect.arrayContaining(['climber', 'preview', 'leaves', 'flowers', 'fruit', 'season', 'export']));
    for (const id of ['trunk', 'roots', 'stems', 'branches', 'sculpt']) expect(shown('climber')).not.toContain(id);
    expect(shown('tree')).not.toContain('climber');
    expect(shown('shrub')).not.toContain('climber');
  });

  it('Flowers sit next to Fruit, and Stems take the place of Trunk', () => {
    const ids = PANELS.map((panel) => panel.id);
    expect(ids.indexOf('flowers')).toBe(ids.indexOf('fruit') - 1);
    expect(ids.indexOf('stems')).toBe(ids.indexOf('trunk') + 1);
  });

  it('every Habit-free panel shows for every Habit', () => {
    for (const habit of ['tree', 'shrub'] as const) expect(shown(habit)).toEqual(expect.arrayContaining(['start', 'preview', 'sculpt', 'materials', 'wind', 'export']));
  });
});
