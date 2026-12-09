import { describe, expect, it } from 'vitest';
import { CURRENT_SCHEMA_VERSION, DEFAULT_DEFINITION } from '@casmo/tree.js';
import { createEditorStore } from './store';
import { AUTOSAVE_KEPT_KEY, AUTOSAVE_KEY, loadAutosave as readAutosave, startAutosave } from './autosave';
import { loadStart } from './starts';
import { currentStyle, switchStyle } from './style-switch';

/** In-memory stand-in for localStorage. */
function memoryStorage(): Storage {
  const items = new Map<string, string>();
  return {
    get length() {
      return items.size;
    },
    key: (index) => [...items.keys()][index] ?? null,
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => void items.set(key, String(value)),
    removeItem: (key) => void items.delete(key),
    clear: () => items.clear(),
  };
}

/** The restored state (the tests below expect no notice). */
function loadAutosave(storage: Storage) {
  const { saved, notice } = readAutosave(storage);
  expect(notice).toBeNull();
  return saved;
}

describe('editor autosave', () => {
  it('restores the last state in a new session', () => {
    const storage = memoryStorage();
    const store = createEditorStore({ definition: DEFAULT_DEFINITION, source: 'broadleaf/low-poly' });
    startAutosave(store, storage);
    store.editDefinition({ name: 'My oak', tree: { trunk: { length: 4.2 } } });
    store.set({ seed: 7, growth: 0.4, season: 0.8 });

    const restored = createEditorStore(loadAutosave(storage)!);
    expect(restored.state).toEqual(store.state);
  });

  it('restores the Preview Host, Climber Mode, Reach limit and Follow Host Season, never writing them into the Definition (ADR 0038)', async () => {
    const storage = memoryStorage();
    const store = createEditorStore({ definition: await loadStart('common-ivy/low-poly'), source: 'common-ivy/low-poly' });
    startAutosave(store, storage);
    store.set({ previewHost: 'tree', climberMode: 'climb', reach: 1.5, followHostSeason: false });

    const restored = loadAutosave(storage)!;
    expect(restored).toMatchObject({ previewHost: 'tree', climberMode: 'climb', reach: 1.5, followHostSeason: false });
    expect(JSON.stringify(restored.definition)).not.toMatch(/previewHost|climberMode|followHostSeason/);
    expect(createEditorStore(restored).state).toEqual(store.state);
  });

  it('restores the Attachment Points and Clear Zones of the session, never in the Definition (ADR 0038)', async () => {
    const storage = memoryStorage();
    const store = createEditorStore({ definition: await loadStart('common-ivy/low-poly'), source: 'common-ivy/low-poly' });
    startAutosave(store, storage);
    store.set({ points: [{ name: 'nail', position: [0.2, 1.2, -0.1] }], clearZones: [{ position: [0, 1, -0.1], size: [0.6, 0.8, 0.4] }] });

    const restored = loadAutosave(storage)!;
    expect(restored).toMatchObject({ points: [{ name: 'nail', position: [0.2, 1.2, -0.1] }], clearZones: [{ position: [0, 1, -0.1], size: [0.6, 0.8, 0.4] }] });
    expect(JSON.stringify(restored.definition)).not.toMatch(/nail|clearZones/);
    expect(createEditorStore(restored).state).toEqual(store.state);
    // An older save has none: the Preview Host's presets and no Clear Zones.
    storage.setItem(AUTOSAVE_KEY, JSON.stringify({ version: 2, state: { definition: store.state.definition } }));
    expect(createEditorStore(loadAutosave(storage)!).state).toMatchObject({ points: null, clearZones: [] });
  });

  it('reads an older autosave without a Preview Host as the Wall, and an unknown Preview Host as the Wall', () => {
    const storage = memoryStorage();
    storage.setItem(AUTOSAVE_KEY, JSON.stringify({ version: 2, state: { definition: DEFAULT_DEFINITION, previewHost: 'castle', climberMode: 'sideways' } }));
    const store = createEditorStore(loadAutosave(storage)!);
    expect(store.state).toMatchObject({ previewHost: 'wall', climberMode: 'auto', reach: null, followHostSeason: true });
  });

  it('restores the Species and Style started from, after a Style switch too', async () => {
    const storage = memoryStorage();
    const store = createEditorStore({ definition: await loadStart('oak/low-poly'), source: 'oak/low-poly' });
    startAutosave(store, storage);
    await switchStyle(store, 'realistic');

    const restored = loadAutosave(storage)!;
    expect(restored.source).toBe('oak/realistic');
    expect(restored.definition.species).toBe('oak');
    expect(currentStyle({ definition: restored.definition, source: restored.source! })).toBe('realistic');
  });

  it('restores Leaf Palette and Inner Glow edits', async () => {
    const storage = memoryStorage();
    const store = createEditorStore({ definition: await loadStart('oak/enchanted'), source: 'oak/enchanted' });
    startAutosave(store, storage);
    store.editDefinition({ materials: { innerGlow: { leaf: 0.35, veins: 2.4 } } });
    store.editDefinition({ season: { leafPalettes: [{ leafColor: [{ t: 0, value: '#1188aa' }], accent: '#ff8800' }] } });

    const restored = createEditorStore(loadAutosave(storage)!);
    expect(restored.state).toEqual(store.state);
    expect(restored.state.definition.materials.innerGlow).toEqual({ leaf: 0.35, veins: 2.4 });
    expect(restored.state.definition.season.leafPalettes).toEqual([{ leafColor: [{ t: 0, value: '#1188aa' }], accent: '#ff8800' }]);
  });

  it('reads a starting point saved with an old "<style>/<form>" id as Species + Style', () => {
    const storage = memoryStorage();
    storage.setItem(AUTOSAVE_KEY, JSON.stringify({ version: 1, state: { definition: DEFAULT_DEFINITION, source: 'stylized/conifer' } }));
    expect(loadAutosave(storage)?.source).toBe('conifer/stylized');
  });

  it('has nothing to restore when nothing was saved', () => {
    expect(readAutosave(memoryStorage())).toEqual({ saved: null, notice: null });
  });

  it('saves the wrapper at version 2 (ADR 0035), holding a Shrub too', async () => {
    const storage = memoryStorage();
    const store = createEditorStore({ definition: await loadStart('hydrangea/realistic'), source: 'hydrangea/realistic' });
    startAutosave(store, storage);
    const written = JSON.parse(storage.getItem(AUTOSAVE_KEY)!);
    expect(written).toMatchObject({ version: 2, state: { source: 'hydrangea/realistic', definition: { schemaVersion: CURRENT_SCHEMA_VERSION, habit: 'shrub' } } });
    expect(createEditorStore(loadAutosave(storage)!).state).toEqual(store.state);
  });

  it('migrates a version 1 wrapper, its Tree Definition to Schema Version 4', () => {
    const storage = memoryStorage();
    const v3 = { schemaVersion: 3, name: 'Old oak', trunk: { length: 5.5 }, sculpts: [{ seed: 2, path: '0', action: 'delete' }] };
    storage.setItem(AUTOSAVE_KEY, JSON.stringify({ version: 1, state: { definition: v3, seed: 2, growth: 0.7, season: 0.4, source: 'oak/realistic' } }));
    const init = loadAutosave(storage)!;
    expect(init).toMatchObject({ seed: 2, growth: 0.7, season: 0.4, source: 'oak/realistic' });
    expect(init.definition).toMatchObject({ schemaVersion: CURRENT_SCHEMA_VERSION, habit: 'tree', name: 'Old oak', tree: { trunk: { length: 5.5 }, sculpts: [{ seed: 2, path: '0', action: 'cut' }] } });
  });

  it.each([
    ['a newer wrapper', JSON.stringify({ version: 3, state: { definition: DEFAULT_DEFINITION }, host: 'wall' })],
    ['an unknown wrapper', JSON.stringify({ version: 'beta', data: {} })],
    ['an unreadable save', '{not json'],
    ['a save whose Definition cannot be read', JSON.stringify({ version: 2, state: { definition: { schemaVersion: 2, trunk: { length: -1 } }, seed: 1 } })],
  ])('keeps %s (not overwritten): the editor starts fresh with a notice', (_, json) => {
    const storage = memoryStorage();
    storage.setItem(AUTOSAVE_KEY, json);
    const { saved, notice } = readAutosave(storage);
    expect(saved).toBeNull();
    expect(notice).toMatch(/kept/);
    expect(notice).toContain(AUTOSAVE_KEPT_KEY);
    expect(storage.getItem(AUTOSAVE_KEPT_KEY)).toBe(json);

    // The fresh start autosaves as usual, and the kept save stays.
    startAutosave(createEditorStore({ definition: DEFAULT_DEFINITION }), storage);
    expect(JSON.parse(storage.getItem(AUTOSAVE_KEY)!).version).toBe(2);
    expect(storage.getItem(AUTOSAVE_KEPT_KEY)).toBe(json);
  });

  it('migrates a Definition saved with an older schema version', () => {
    const storage = memoryStorage();
    const old = { schemaVersion: 1, trunk: { length: 3.5 }, bark: { color: '#664422' } };
    storage.setItem(AUTOSAVE_KEY, JSON.stringify({ state: { definition: old, seed: 3, growth: 0.5, season: 0.2, source: 'old.json' } }));
    const init = loadAutosave(storage)!;
    expect(init).toMatchObject({ seed: 3, growth: 0.5, season: 0.2, source: 'old.json' });
    expect(init.definition).toMatchObject({ schemaVersion: CURRENT_SCHEMA_VERSION, habit: 'tree', tree: { trunk: { length: 3.5 } } });
  });

  it('keeps editing when the browser refuses to store (quota, private mode)', () => {
    const storage = memoryStorage();
    storage.setItem = () => {
      throw new Error('QuotaExceededError');
    };
    const store = createEditorStore({ definition: DEFAULT_DEFINITION });
    startAutosave(store, storage);
    expect(() => store.set({ seed: 5 })).not.toThrow();
  });

  it('stops saving when stopped', () => {
    const storage = memoryStorage();
    const store = createEditorStore({ definition: DEFAULT_DEFINITION });
    const stop = startAutosave(store, storage);
    store.set({ seed: 5 });
    stop();
    store.set({ seed: 6 });
    expect(loadAutosave(storage)?.seed).toBe(5);
  });
});
