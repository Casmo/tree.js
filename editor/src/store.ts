// The editor's single source of truth: the Plant Definition being designed (of any Habit) plus the preview's
// Seed, Growth and Season, and the editing session a Climber adds (its Preview Host and runtime options,
// ADR 0038), which never go into the Definition. Every panel writes through this store and every view subscribes to it.
// States are immutable snapshots (a new object per change; `definition` is replaced, never
// mutated), so undo/redo can keep a list of them and autosave can serialise one.
import { CLIMBER_MODES, extendDefinition, parseDefinition, type ClimberMode, type DefinitionPatch, type PlantDefinition } from '@casmo/tree.js';

/**
 * What a Climber grows over in the preview (its Preview Host, ADR 0038): the Wall or Trellis Demo Host, a
 * Catalogue Oak, nothing (ground cover), or the designer's own glTF.
 */
export type PreviewHostKind = 'wall' | 'trellis' | 'tree' | 'none' | 'gltf';
/** Every Preview Host, in the picker's order. */
export const PREVIEW_HOSTS: readonly PreviewHostKind[] = ['wall', 'trellis', 'tree', 'none', 'gltf'];

export interface EditorState {
  /** The Plant Definition being designed, of any Habit (always complete and valid). */
  readonly definition: PlantDefinition;
  /** The preview's Seed (non-negative integer). Not part of the Definition. */
  readonly seed: number;
  /** The preview's Growth, 0..1. */
  readonly growth: number;
  /** The preview's Season, 0..1. */
  readonly season: number;
  /** Where the Definition came from (a Style/Form label or an imported file name). */
  readonly source: string;
  /** What a Climber grows over in the preview (default the Wall). Session state: never in the Definition. */
  readonly previewHost: PreviewHostKind;
  /** The preview Climber's Climber Mode (a runtime option, default 'auto'). */
  readonly climberMode: ClimberMode;
  /** The preview Climber's Reach limit, metres (a runtime option); null = none, the Seed's Reach. */
  readonly reach: number | null;
  /** Whether the preview Climber follows its Host Tree's Season (on the Tree Preview Host; default true). */
  readonly followHostSeason: boolean;
}

/** Fields of the state to replace. */
export type EditorStatePatch = Partial<EditorState>;

export type EditorListener = (state: EditorState, previous: EditorState) => void;

export interface EditorStore {
  /** The current state (a frozen snapshot; replaced on every change). */
  readonly state: EditorState;
  /** Calls `listener` after every change; returns the unsubscribe function. */
  subscribe(listener: EditorListener): () => void;
  /**
   * Replaces any fields of the state. Seed is floored to a non-negative integer, Growth and
   * Season are clamped to 0..1, a Definition is validated (throws DefinitionError).
   * This is also how undo/redo restores a snapshot.
   */
  set(partial: EditorStatePatch): void;
  /** Changes some parameters of the Definition (deep merge, arrays replace); throws on invalid values. */
  editDefinition(patch: DefinitionPatch): void;
  /**
   * Starts over from a Definition object or JSON string of any Habit (older schema versions, e.g. a
   * `.tree.json`, are migrated).
   */
  loadDefinition(input: unknown, source: string): void;
}

export interface EditorStoreInit {
  definition: PlantDefinition;
  seed?: number;
  growth?: number;
  season?: number;
  source?: string;
  previewHost?: PreviewHostKind;
  climberMode?: ClimberMode;
  reach?: number | null;
  followHostSeason?: boolean;
}

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

function normalise(state: EditorState): EditorState {
  return Object.freeze({
    ...state,
    seed: Math.max(0, Math.floor(state.seed)),
    growth: clamp01(state.growth),
    season: clamp01(state.season),
    previewHost: PREVIEW_HOSTS.includes(state.previewHost) ? state.previewHost : 'wall',
    climberMode: CLIMBER_MODES.includes(state.climberMode) ? state.climberMode : 'auto',
    reach: typeof state.reach === 'number' && state.reach > 0 && Number.isFinite(state.reach) ? state.reach : null,
    followHostSeason: state.followHostSeason !== false,
  });
}

function sameState(a: EditorState, b: EditorState): boolean {
  return (Object.keys(a) as (keyof EditorState)[]).every((key) => a[key] === b[key]);
}

export function createEditorStore(init: EditorStoreInit): EditorStore {
  let state = normalise({
    definition: parseDefinition(init.definition),
    seed: init.seed ?? 1,
    growth: init.growth ?? 1,
    season: init.season ?? 0.37,
    source: init.source ?? '',
    previewHost: init.previewHost ?? 'wall',
    climberMode: init.climberMode ?? 'auto',
    reach: init.reach ?? null,
    followHostSeason: init.followHostSeason ?? true,
  });
  const listeners = new Set<EditorListener>();

  const set = (partial: EditorStatePatch): void => {
    const definition =
      partial.definition && partial.definition !== state.definition ? parseDefinition(partial.definition) : state.definition;
    const next = normalise({ ...state, ...partial, definition });
    if (sameState(next, state)) return;
    const previous = state;
    state = next;
    for (const listener of listeners) listener(state, previous);
  };

  return {
    get state() {
      return state;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    set,
    editDefinition(patch) {
      set({ definition: extendDefinition(state.definition, patch) });
    },
    loadDefinition(input, source) {
      set({ definition: parseDefinition(input), source });
    },
  };
}
