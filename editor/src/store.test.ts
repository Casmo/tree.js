import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { DEFAULT_DEFINITION, DEFAULT_SHRUB_DEFINITION, DefinitionError } from '@casmo/tree.js';
import { createEditorStore } from './store';
import { treeOf } from './test-tree';

describe('editor store', () => {
  it('starts from a Definition with Seed 1, fully grown, in summer', () => {
    const store = createEditorStore({ definition: DEFAULT_DEFINITION, source: 'Default' });
    expect(store.state).toMatchObject({ seed: 1, growth: 1, season: 0.37, source: 'Default' });
    expect(store.state.definition).toEqual(DEFAULT_DEFINITION);
  });

  it('edits a parameter of the Definition and tells listeners what changed', () => {
    const store = createEditorStore({ definition: DEFAULT_DEFINITION });
    const seen: [number, number][] = [];
    store.subscribe((state, previous) => seen.push([treeOf(previous.definition).trunk.length, treeOf(state.definition).trunk.length]));
    store.editDefinition({ tree: { trunk: { length: 7.5 } } });
    expect(treeOf(store.state.definition).trunk.length).toBe(7.5);
    expect(seen).toEqual([[DEFAULT_DEFINITION.tree.trunk.length, 7.5]]);
  });

  it('rejects an invalid edit and keeps the state', () => {
    const store = createEditorStore({ definition: DEFAULT_DEFINITION });
    const before = store.state;
    expect(() => store.editDefinition({ tree: { trunk: { length: -1 } } })).toThrow(DefinitionError);
    expect(store.state).toBe(before);
  });

  it('keeps Seed a non-negative integer and Growth/Season within 0..1', () => {
    const store = createEditorStore({ definition: DEFAULT_DEFINITION });
    store.set({ seed: 12.7, growth: 1.4, season: -0.2 });
    expect(store.state).toMatchObject({ seed: 12, growth: 1, season: 0 });
    store.set({ seed: -3 });
    expect(store.state.seed).toBe(0);
  });

  it('keeps the Preview Host and a Climber\'s runtime options beside the Definition: the Wall, auto, no Reach limit, following its Host Tree\'s Season (ADR 0038)', () => {
    const store = createEditorStore({ definition: DEFAULT_DEFINITION });
    expect(store.state).toMatchObject({ previewHost: 'wall', climberMode: 'auto', reach: null, followHostSeason: true });
    store.set({ previewHost: 'trellis', climberMode: 'trail', reach: 2.5, followHostSeason: false });
    expect(store.state).toMatchObject({ previewHost: 'trellis', climberMode: 'trail', reach: 2.5, followHostSeason: false });
    expect(store.state.definition).toEqual(DEFAULT_DEFINITION);
    // A Reach limit is a length > 0; anything else means no limit.
    store.set({ reach: 0 });
    expect(store.state.reach).toBeNull();
  });

  it("keeps the Preview Host's Attachment Points and the Clear Zones as session state: the Host's presets until edited (ADR 0038)", () => {
    const store = createEditorStore({ definition: DEFAULT_DEFINITION });
    expect(store.state).toMatchObject({ points: null, clearZones: [] });
    const points = [{ name: 'nail', position: [0.2, 1.2, -0.1] as [number, number, number] }];
    const clearZones = [{ position: [0, 1, -0.1] as [number, number, number], size: [0.6, 0.8, 0.4] as [number, number, number] }];
    store.set({ points, clearZones });
    expect(store.state).toMatchObject({ points, clearZones });
    expect(store.state.definition).toEqual(DEFAULT_DEFINITION);
    // Points belong to their Preview Host: another one starts from its own presets; Clear Zones stay.
    store.set({ previewHost: 'trellis' });
    expect(store.state).toMatchObject({ previewHost: 'trellis', points: null, clearZones });
    // Unless given together (undo restores a whole snapshot).
    store.set({ previewHost: 'wall', points });
    expect(store.state).toMatchObject({ previewHost: 'wall', points });
    // Unreadable ones are dropped (an old or hand-edited autosave).
    store.set({ points: [{ name: '', position: [0, 0, 0] }, { name: 'ok', position: [1, 2, 3] }, { name: 'bad', position: [1, Number.NaN, 3] }] as never });
    expect(store.state.points).toEqual([{ name: 'ok', position: [1, 2, 3] }]);
    store.set({ clearZones: [{ position: [0, 0, 0], size: [0, 1, 1] }, { position: [0, 0], size: [1, 1, 1] }] as never });
    expect(store.state.clearZones).toEqual([]);
    store.set({ points: 'many' as never });
    expect(store.state.points).toBeNull();
  });

  it('loads JSON (migrating old versions) as the new starting point', () => {
    const store = createEditorStore({ definition: DEFAULT_DEFINITION });
    store.loadDefinition('{"schemaVersion": 1, "trunk": {"length": 3}}', 'old.json');
    expect(store.state.definition.schemaVersion).toBe(DEFAULT_DEFINITION.schemaVersion);
    expect(treeOf(store.state.definition).trunk.length).toBe(3);
    expect(store.state.source).toBe('old.json');
  });

  it('only notifies listeners when something changed, and stops after unsubscribe', () => {
    const store = createEditorStore({ definition: DEFAULT_DEFINITION });
    let calls = 0;
    const off = store.subscribe(() => calls++);
    store.set({ growth: 1 });
    expect(calls).toBe(0);
    store.set({ growth: 0.5 });
    off();
    store.set({ growth: 0.2 });
    expect(calls).toBe(1);
  });

  it('opens a .tree.json of every older schema version (v1-v3), migrated to Schema Version 4', () => {
    for (const version of ['1', '2-broadleaf', '2-conifer', '3']) {
      const json = readFileSync(new URL(`../../test/fixtures/definition-v${version}.json`, import.meta.url), 'utf8');
      const store = createEditorStore({ definition: DEFAULT_SHRUB_DEFINITION });
      store.loadDefinition(json, `old-v${version}.tree.json`);
      expect(store.state.definition).toMatchObject({ schemaVersion: 4, habit: 'tree' });
      expect(store.state.source).toBe(`old-v${version}.tree.json`);
    }
  });

  it('designs a Plant of any Habit: a Shrub loads and edits like a Tree', () => {
    const store = createEditorStore({ definition: DEFAULT_DEFINITION });
    store.loadDefinition(JSON.stringify(DEFAULT_SHRUB_DEFINITION), 'shrub.plant.json');
    expect(store.state.definition.habit).toBe('shrub');
    store.editDefinition({ shrub: { stems: { fan: 60 } } });
    expect(store.state.definition).toMatchObject({ habit: 'shrub', shrub: { stems: { fan: 60 } } });
  });
});
