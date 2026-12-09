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

/** A position or size, metres, in the space around the preview Climber's Rooting Point (its parent's). */
export type Vec3Tuple = readonly [number, number, number];

/** An Attachment Point of the Preview Host as the editor keeps it: a name and a position. */
export interface EditorPoint {
  readonly name: string;
  readonly position: Vec3Tuple;
}

/** A Clear Zone of the preview: a box (centre and size, metres). */
export interface EditorClearZone {
  readonly position: Vec3Tuple;
  readonly size: Vec3Tuple;
}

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
  /**
   * The Preview Host's Attachment Points; null = the ones it brings (a Demo Host's presets, an own glTF's
   * `attach_*` empties) until the designer edits them. A new Preview Host starts from its own again.
   */
  readonly points: readonly EditorPoint[] | null;
  /** The Clear Zones of the preview (boxes), on whatever Preview Host. */
  readonly clearZones: readonly EditorClearZone[];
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
  points?: readonly EditorPoint[] | null;
  clearZones?: readonly EditorClearZone[];
}

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

const isVec3 = (value: unknown): value is Vec3Tuple =>
  Array.isArray(value) && value.length === 3 && value.every((n) => typeof n === 'number' && Number.isFinite(n));
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

/** The readable Attachment Points (a non-empty name and a position; the same list when all are); null when not a list. */
function readPoints(points: unknown): readonly EditorPoint[] | null {
  if (!Array.isArray(points)) return null;
  const readable = (p: unknown) => isObject(p) && typeof p.name === 'string' && p.name.trim() !== '' && isVec3(p.position);
  return points.every(readable) ? (points as EditorPoint[]) : (points.filter(readable) as EditorPoint[]);
}

/** The readable Clear Zones (a position and a size > 0). */
function readClearZones(zones: unknown): readonly EditorClearZone[] {
  if (!Array.isArray(zones)) return [];
  const readable = (z: unknown) => isObject(z) && isVec3(z.position) && isVec3(z.size) && z.size.every((n) => n > 0);
  return zones.every(readable) ? (zones as EditorClearZone[]) : (zones.filter(readable) as EditorClearZone[]);
}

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
    points: readPoints(state.points),
    clearZones: readClearZones(state.clearZones),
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
    points: init.points ?? null,
    clearZones: init.clearZones ?? [],
  });
  const listeners = new Set<EditorListener>();

  const set = (partial: EditorStatePatch): void => {
    const definition =
      partial.definition && partial.definition !== state.definition ? parseDefinition(partial.definition) : state.definition;
    // Attachment Points belong to their Preview Host: another one starts from its own (unless given too).
    const hostChanged = partial.previewHost !== undefined && partial.previewHost !== state.previewHost && !('points' in partial);
    const next = normalise({ ...state, ...partial, definition, ...(hostChanged && { points: null }) });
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
