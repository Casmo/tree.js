import { describe, expect, it } from 'vitest';
import { CURRENT_SCHEMA_VERSION, DEFAULT_DEFINITION } from '@casmo/tree.js';
import { createEditorStore } from './store';
import { AUTOSAVE_KEY, loadAutosave, startAutosave } from './autosave';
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

  it('has nothing to restore when nothing was saved, or the save is unreadable', () => {
    const storage = memoryStorage();
    expect(loadAutosave(storage)).toBeNull();
    storage.setItem(AUTOSAVE_KEY, '{not json');
    expect(loadAutosave(storage)).toBeNull();
    storage.setItem(AUTOSAVE_KEY, JSON.stringify({ state: { definition: { schemaVersion: 2, trunk: { length: -1 } }, seed: 1 } }));
    expect(loadAutosave(storage)).toBeNull();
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
