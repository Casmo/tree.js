import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_DEFINITION, extendDefinition } from '@casmo/tree.js';
import { mayStart, openingWork, startLabel } from './opening-work';
import { loadStart } from './starts';

const never = () => Promise.reject(new Error('should not ask'));

describe('opening work', () => {
  it('without ?start= continues the autosave', async () => {
    const saved = { definition: extendDefinition(DEFAULT_DEFINITION, { name: 'Mine' }), seed: 4, source: 'my.tree.json' };
    const opened = await openingWork({ start: null, saved, confirm: never });
    expect(opened).toEqual({ initialState: saved, openedFrom: 'autosave' });
  });

  it('without ?start= or autosave starts from the default start', async () => {
    const opened = await openingWork({ start: null, saved: null, confirm: never });
    expect(opened.openedFrom).toBe('start');
    expect(opened.initialState.source).toBe('broadleaf/low-poly');
    expect(opened.initialState.definition).toEqual(await loadStart('broadleaf/low-poly'));
  });

  it('?start= with no autosave loads the start without asking', async () => {
    const opened = await openingWork({ start: 'oak/realistic', saved: null, confirm: never });
    expect(opened).toEqual({ initialState: { definition: await loadStart('oak/realistic'), source: 'oak/realistic' }, openedFrom: 'start' });
  });

  it('?start= over an unedited autosave (other Seed, Growth or Season too) loads the start without asking', async () => {
    const saved = { definition: await loadStart('pine/low-poly'), seed: 9, growth: 0.3, season: 0.8, source: 'pine/low-poly' };
    const opened = await openingWork({ start: 'oak/realistic', saved, confirm: never });
    expect(opened.openedFrom).toBe('start');
    expect(opened.initialState.source).toBe('oak/realistic');
  });

  it('?start= over an unedited autosave of an old "<style>/<form>" id loads without asking', async () => {
    const saved = { definition: await loadStart('broadleaf/stylized'), source: 'stylized/broadleaf' };
    expect((await openingWork({ start: 'oak/realistic', saved, confirm: never })).openedFrom).toBe('start');
  });

  it('?start= over edited work asks "<Species> / <Style>" and Replace loads the start', async () => {
    const saved = { definition: extendDefinition(await loadStart('pine/low-poly'), { tree: { trunk: { length: 4.2 } } }), source: 'pine/low-poly' };
    const confirm = vi.fn(async () => true);
    const opened = await openingWork({ start: 'oak/realistic', saved, confirm });
    expect(confirm).toHaveBeenCalledWith('Oak / Realistic');
    expect(opened.openedFrom).toBe('start');
    expect(opened.initialState.definition).toEqual(await loadStart('oak/realistic'));
  });

  it('?start= over edited work, Keep my work continues the autosave', async () => {
    const saved = { definition: extendDefinition(await loadStart('pine/low-poly'), { tree: { trunk: { length: 4.2 } } }), seed: 3, source: 'pine/low-poly' };
    const opened = await openingWork({ start: 'oak/realistic', saved, confirm: async () => false });
    expect(opened).toEqual({ initialState: saved, openedFrom: 'autosave' });
  });

  it('an imported file in the autosave counts as edited work', async () => {
    const saved = { definition: DEFAULT_DEFINITION, source: 'my-oak.tree.json' };
    const confirm = vi.fn(async () => false);
    await openingWork({ start: 'conifer/painterly', saved, confirm });
    expect(confirm).toHaveBeenCalledWith('Generic conifer / Painterly');
  });

  it('an unknown ?start= fails as before, without asking', async () => {
    const saved = { definition: DEFAULT_DEFINITION, source: 'my-oak.tree.json' };
    await expect(openingWork({ start: 'nope/realistic', saved, confirm: never })).rejects.toThrow('Unknown starting point "nope/realistic"');
  });
});

describe('start label', () => {
  it('names the Species (or generic Form) and the Style', () => {
    expect(startLabel('oak/realistic')).toBe('Oak / Realistic');
    expect(startLabel('low-poly/broadleaf')).toBe('Generic broadleaf / Low-poly');
  });

  it('names a Shrub start by its Species and Style', () => {
    expect(startLabel('hydrangea/low-poly')).toBe('Hydrangea / Low-poly');
  });
});

describe('picking a start in the Start picker', () => {
  it('a start of the same Habit replaces the design without asking (undo brings it back)', async () => {
    const current = { definition: extendDefinition(await loadStart('oak/low-poly'), { name: 'Edited' }), source: 'oak/low-poly' };
    expect(await mayStart({ current, start: 'pine/low-poly', confirm: never })).toBe(true);
  });

  it('a start of another Habit over edited work asks first, with the replace dialog (no conversion)', async () => {
    const current = { definition: extendDefinition(await loadStart('oak/low-poly'), { name: 'Edited' }), source: 'oak/low-poly' };
    const confirm = vi.fn((label: string) => Promise.resolve(label === 'Hydrangea / Low-poly'));
    expect(await mayStart({ current, start: 'hydrangea/low-poly', confirm })).toBe(true);
    expect(confirm).toHaveBeenCalledWith('Hydrangea / Low-poly');
    expect(await mayStart({ current, start: 'rugosa-rose/low-poly', confirm: () => Promise.resolve(false) })).toBe(false);
  });

  it('a start of another Habit over unedited work does not ask', async () => {
    const current = { definition: await loadStart('hydrangea/realistic'), source: 'hydrangea/realistic' };
    expect(await mayStart({ current, start: 'oak/realistic', confirm: never })).toBe(true);
  });
});
