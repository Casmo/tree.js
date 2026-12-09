// Autosave: the editor's current state is written to browser storage after every change and
// restored on the next visit, so a refresh loses nothing. The wrapper is at version 2 (ADR 0035) and is
// checked on load: version 2 and version 1 (or the unversioned wrapper before it) are read, their
// Definition through parseDefinition (older schema versions migrate). Anything else (a newer or unknown
// wrapper, or a save that cannot be read) is kept under AUTOSAVE_KEPT_KEY, never overwritten, and the
// editor starts fresh with a notice.
// `source` keeps the Species and Style started from ("oak/realistic") or the imported file name.
// The editing session a Climber adds (Preview Host, its Attachment Points, Clear Zones, Climber Mode, Reach limit,
// Follow Host Season) is kept in
// `state` too, beside (never in) the Definition (ADR 0038); an own glTF's file is in IndexedDB (gltf-store.ts).
import { parseDefinition } from '@casmo/tree.js';
import { parseStartId } from './starts';
import type { EditorState, EditorStore, EditorStoreInit } from './store';

/** The storage key of the autosave (the brand's key, kept from before 1.0: ADR 0034). */
export const AUTOSAVE_KEY = 'tree-editor:autosave';
/** Where an autosave the editor cannot read is kept, so the fresh start does not overwrite it. */
export const AUTOSAVE_KEPT_KEY = 'tree-editor:autosave:kept';

const AUTOSAVE_VERSION = 2;

interface SavedEditor {
  version: typeof AUTOSAVE_VERSION;
  state: Pick<EditorState, 'definition' | 'seed' | 'growth' | 'season' | 'source' | 'previewHost' | 'climberMode' | 'reach' | 'followHostSeason' | 'points' | 'clearZones'>;
}

function save(storage: Storage, state: EditorState): void {
  const { definition, seed, growth, season, source, previewHost, climberMode, reach, followHostSeason, points, clearZones } = state;
  const saved: SavedEditor = {
    version: AUTOSAVE_VERSION,
    state: { definition, seed, growth, season, source, previewHost, climberMode, reach, followHostSeason, points, clearZones },
  };
  try {
    storage.setItem(AUTOSAVE_KEY, JSON.stringify(saved));
  } catch (error) {
    console.warn('Tree Editor: could not autosave', error); // full or disabled storage: keep editing
  }
}

/** Saves the store's state now and after every change; returns the stop function. */
export function startAutosave(store: EditorStore, storage: Storage): () => void {
  save(storage, store.state);
  return store.subscribe((state) => save(storage, state));
}

export interface AutosaveRead {
  /** The state to continue from; null when there is none (or it could not be read). */
  saved: EditorStoreInit | null;
  /** What to tell the person when the autosave could not be read (it was kept); null otherwise. */
  notice: string | null;
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** The state of a wrapper this editor reads (versions 1 and 2, or unversioned); throws for any other. */
function readWrapper(json: string): EditorStoreInit {
  const wrapper: unknown = JSON.parse(json);
  if (!isObject(wrapper)) throw new Error('not an autosave');
  const { version = 1, state } = wrapper;
  if (version !== 1 && version !== AUTOSAVE_VERSION) throw new Error(`unknown autosave version ${JSON.stringify(version)}`);
  if (!isObject(state)) throw new Error('no state');
  const number = (value: unknown): number | undefined => (typeof value === 'number' && Number.isFinite(value) ? value : undefined);
  return {
    definition: parseDefinition(state.definition),
    seed: number(state.seed),
    growth: number(state.growth),
    season: number(state.season),
    // The Species + Style started from ("oak/realistic"; old "<style>/<form>" ids read as the new form).
    source: typeof state.source === 'string' ? (parseStartId(state.source)?.id ?? state.source) : undefined,
    // The session (unknown values fall back to the defaults in the store).
    previewHost: state.previewHost as EditorStoreInit['previewHost'],
    climberMode: state.climberMode as EditorStoreInit['climberMode'],
    reach: number(state.reach) ?? null,
    followHostSeason: typeof state.followHostSeason === 'boolean' ? state.followHostSeason : undefined,
    // Unreadable Attachment Points and Clear Zones are dropped by the store.
    points: state.points as EditorStoreInit['points'],
    clearZones: state.clearZones as EditorStoreInit['clearZones'],
  };
}

/**
 * The last autosaved state. A save this editor cannot read is moved to {@link AUTOSAVE_KEPT_KEY} (so the
 * fresh start's autosave does not overwrite it) and reported in `notice`.
 */
export function loadAutosave(storage: Storage): AutosaveRead {
  let json: string | null;
  try {
    json = storage.getItem(AUTOSAVE_KEY);
  } catch {
    return { saved: null, notice: null }; // storage disabled
  }
  if (json === null) return { saved: null, notice: null };
  try {
    return { saved: readWrapper(json), notice: null };
  } catch {
    try {
      storage.setItem(AUTOSAVE_KEPT_KEY, json);
    } catch {
      return { saved: null, notice: 'Your autosaved work could not be read and there is no room to keep it: this start will replace it.' };
    }
    return {
      saved: null,
      notice: `Your autosaved work could not be read (it may be from a newer Tree Editor). It is kept in browser storage under "${AUTOSAVE_KEPT_KEY}"; the editor started fresh.`,
    };
  }
}
