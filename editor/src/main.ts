// Tree Editor app: wires the store, the preview and the sidebar panels together.
// Built only on the library's public API (`@casmo/tree.js` and its Style subpaths).
// Query parameters: ?start=<species>/<style>, e.g. oak/realistic or conifer/low-poly (old <style>/<form>
// ids still work) (default: the autosaved work, else the first Style; asks before replacing edited
// work), ?seed=,
// ?growth=, ?season=, ?backend=webgl (WebGPURenderer's WebGL2 fallback).
import { sceneWind, type Wind } from '@casmo/tree.js';
import { loadAutosave, startAutosave } from './autosave';
import type { EffectsPreview } from './effects-preview';
import { createHistory, type EditorHistory } from './history';
import { bindHistoryShortcuts, historyButtons } from './history-controls';
import { PANELS, type PanelContext } from './panels';
import { Preview, type PreviewStatus } from './preview';
import { openingWork } from './opening-work';
import { confirmReplaceDialog } from './replace-dialog';
import { createEditorStore, type EditorStore } from './store';

declare global {
  interface Window {
    /** Editor handle for tests and debugging. */
    treeEditor: {
      status: PreviewStatus;
      backend?: string;
      error?: string;
      store?: EditorStore;
      history?: EditorHistory;
      preview?: Preview;
      /** Tree Effects shown in the preview. */
      effects?: EffectsPreview;
      /** The preview's Wind (tests pin its time for deterministic sway). */
      wind?: Wind;
    };
  }
}

window.treeEditor = { status: 'loading' };
const params = new URLSearchParams(location.search);
const statusEl = document.getElementById('status')!;

function report(message: string | null, isError = message !== null && !/^(Imported|Copied)/.test(message)): void {
  statusEl.textContent = message ?? '';
  statusEl.classList.toggle('error', isError);
}

function optionalNumber(name: string): number | undefined {
  const value = params.get(name);
  return value === null ? undefined : Number(value);
}

async function main(): Promise<void> {
  // An explicit ?start= begins anew, unless it would replace edited work and the user keeps it;
  // otherwise continue the autosaved work (if any). Kept work ignores the link's Seed, Growth and Season.
  const start = params.get('start');
  const { initialState, openedFrom } = await openingWork({ start, saved: loadAutosave(localStorage), confirm: confirmReplaceDialog });
  const fromUrl = start === null || openedFrom === 'start';
  const store = createEditorStore({
    ...initialState,
    seed: (fromUrl ? optionalNumber('seed') : undefined) ?? initialState.seed,
    growth: (fromUrl ? optionalNumber('growth') : undefined) ?? initialState.growth,
    season: (fromUrl ? optionalNumber('season') : undefined) ?? initialState.season,
  });
  startAutosave(store, localStorage);
  // The URL's starting point is now in the autosave: drop it so a reload continues the work.
  const kept = new URLSearchParams(location.search);
  for (const name of ['start', 'seed', 'growth', 'season']) kept.delete(name);
  window.history.replaceState(null, '', `${location.pathname}${kept.size ? `?${kept}` : ''}${location.hash}`);
  const history = createHistory(store);
  bindHistoryShortcuts(window, history);
  document.querySelector('#sidebar header')!.after(historyButtons(history));

  const preview = new Preview(document.getElementById('preview')!, {
    forceWebGL: params.get('backend') === 'webgl',
    onStatus: (status, error) => {
      window.treeEditor.status = status;
      if (error) {
        window.treeEditor.error = error.message;
        report(error.message);
        console.error(error);
      }
    },
  });
  const backend = await preview.init();
  window.treeEditor = { ...window.treeEditor, backend, store, history, preview, wind: sceneWind };

  const context: PanelContext = { store, preview, report: (message) => report(message) };
  const panels = document.getElementById('panels')!;
  for (const panel of PANELS) {
    const section = document.createElement('section');
    section.id = `panel-${panel.id}`;
    const heading = document.createElement('h2');
    heading.textContent = panel.title;
    section.append(heading, panel.render(context));
    panels.append(section);
  }

  preview.connect(store);
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  report(message, true);
  window.treeEditor = { status: 'error', error: message };
  console.error(error);
});
