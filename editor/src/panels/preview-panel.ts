// Preview state that is not part of the Definition: Seed, Growth and Season, and for a Climber its Preview Host
// and runtime options (ADR 0038): Climber Mode, the Reach limit and, on the Tree Preview Host, Follow Host
// Season. They are kept in the autosave and exported in code, never saved in the Definition.
// Seed changes go through the Sculpt Seed guard (a warning when the current Seed has Sculpts).
import { CLIMBER_MODES } from '@casmo/tree.js';
import { saveHostModel } from '../gltf-store';
import { seedGuard } from '../sculpt/seed-dialog';
import { PREVIEW_HOSTS, type PreviewHostKind } from '../store';
import { choiceControl, numberControl, toggleControl } from './controls';
import type { Panel, PanelContext } from './types';

const HOST_LABELS: Record<PreviewHostKind, string> = { wall: 'Wall', trellis: 'Trellis', tree: 'Tree (Oak)', none: 'None (ground cover)', gltf: 'Own glTF…' };
const MODE_LABELS = { auto: 'Auto: climbs, then spills over', climb: 'Climb: only covers the Host', trail: 'Trail: hangs down, as from a planter' } as const;

export const previewPanel: Panel = {
  id: 'preview',
  title: 'Preview',
  render(context) {
    const root = document.createElement('div');
    root.append(
      numberControl(context, {
        label: 'Seed',
        id: 'seed',
        min: 0,
        max: 9999,
        step: 1,
        get: (state) => state.seed,
        set: (store, seed) => void seedGuard(store).changeSeed(seed),
      }),
      numberControl(context, {
        label: 'Growth',
        id: 'growth',
        min: 0,
        max: 1,
        step: 0.01,
        get: (state) => state.growth,
        set: (store, growth) => store.set({ growth }),
      }),
      numberControl(context, {
        label: 'Season',
        id: 'season',
        min: 0,
        max: 1,
        step: 0.01,
        get: (state) => state.season,
        set: (store, season) => store.set({ season }),
      }),
      climberControls(context),
    );
    return root;
  },
};

/** A Climber's Preview Host and runtime options (hidden for other Habits). */
function climberControls(context: PanelContext): HTMLElement {
  const { store } = context;
  const group = document.createElement('div');
  group.id = 'preview-climber';

  // An own glTF: picked with a file input, kept in IndexedDB, then shown.
  const file = document.createElement('input');
  file.type = 'file';
  file.accept = '.glb,.gltf,model/gltf-binary,model/gltf+json';
  file.hidden = true;
  file.id = 'preview-host-file';
  file.setAttribute('aria-label', 'Own glTF Preview Host file');
  file.addEventListener('change', async () => {
    const picked = file.files?.[0];
    file.value = '';
    if (!picked) return;
    try {
      await saveHostModel({ name: picked.name, data: await picked.arrayBuffer() });
      // Shown afresh even when the own glTF was already the Preview Host.
      if (store.state.previewHost === 'gltf') store.set({ previewHost: 'wall' });
      store.set({ previewHost: 'gltf' });
      context.report(`Imported ${picked.name} as the Preview Host.`);
    } catch (error) {
      context.report(`Could not keep ${picked.name}: ${error instanceof Error ? error.message : String(error)}`);
    }
  });
  const host = choiceControl(context, {
    id: 'preview-host',
    label: 'Preview Host',
    choices: PREVIEW_HOSTS,
    labels: HOST_LABELS,
    get: (state) => state.previewHost,
    set: (s, value) => s.set({ previewHost: value as PreviewHostKind }),
  });
  const load = document.createElement('button');
  load.type = 'button';
  load.id = 'preview-host-load';
  load.textContent = 'Load glTF…';
  load.title = 'Grow the Climber over your own model (.glb); its attach_* empties become Attachment Points. Kept in this browser.';
  load.addEventListener('click', () => file.click());

  const mode = choiceControl(context, {
    id: 'climber-mode',
    label: 'Climber Mode',
    choices: CLIMBER_MODES,
    labels: MODE_LABELS,
    get: (state) => state.climberMode,
    set: (s, value) => s.set({ climberMode: value as (typeof CLIMBER_MODES)[number] }),
  });
  const follow = toggleControl(context, {
    id: 'follow-host-season',
    label: 'Follow Host Season',
    get: (state) => state.followHostSeason,
    set: (s, followHostSeason) => s.set({ followHostSeason }),
  });
  group.append(host, load, file, mode, reachControl(context), follow);

  const sync = (): void => {
    const { definition, previewHost } = store.state;
    group.hidden = definition.habit !== 'climber';
    follow.hidden = previewHost !== 'tree';
  };
  store.subscribe(sync);
  sync();
  return group;
}

/** The Reach limit: metres (> 0), or empty for none (the Seed's Reach in the Species' range). */
function reachControl(context: PanelContext): HTMLElement {
  const row = document.createElement('div');
  row.className = 'control';
  const label = document.createElement('label');
  label.htmlFor = 'reach-limit';
  label.textContent = 'Reach limit';
  const input = document.createElement('input');
  input.type = 'number';
  input.id = 'reach-limit';
  Object.assign(input, { min: '0.1', step: '0.1', placeholder: 'none' });
  input.title = 'Lowers the Reach the Seed picks (metres along the Strands); empty = no limit';
  input.addEventListener('change', () => {
    const value = input.valueAsNumber;
    context.store.set({ reach: Number.isFinite(value) && value > 0 ? value : null });
    show();
  });
  const show = (): void => {
    if (document.activeElement !== input) input.value = context.store.state.reach === null ? '' : String(context.store.state.reach);
  };
  context.store.subscribe((state, previous) => state.reach !== previous.reach && show());
  show();
  row.append(label, input);
  return row;
}
