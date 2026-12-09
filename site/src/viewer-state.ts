// The Viewer's state on a Species Page: what the visitor looks at (Style, Seed, Growth, Season, Time
// of Day, Wind, Fruit, Flowers, Snow Cover, and a Climber's Host and Climber Mode). Pure: parsed from and serialised to the query string, so a shared
// link shows exactly what the visitor saw. Values are clamped and defaulted like the library does.
import { CLIMBER_MODES, wrapSeason, type ClimberMode, type StyleName } from '@casmo/tree.js';
import type { SpeciesName } from '@casmo/tree.js/species';
import { decimal, isStyle } from './query-values';
import { SPECIES_PAGE_SEED } from './species-page';

export interface ViewerState {
  /** The Species id (from the page, not the query string), e.g. 'oak'. */
  species: SpeciesName;
  style: StyleName;
  seed: number;
  /** 0 (sapling) .. 1 (fully grown). */
  growth: number;
  /** 0 (first day of spring) .. 1 (last day of winter). */
  season: number;
  /** Hours, 0 .. 24 (12 = midday). */
  timeOfDay: number;
  /** Whether the tree sways in the Wind. */
  wind: boolean;
  /** Whether a fruiting Species shows its Fruit. */
  fruit: boolean;
  /** Whether a flowering Species shows its Flowers. */
  flowers: boolean;
  /** Snow Cover amount, 0 .. 1. */
  snow: number;
  /** What a Climber grows over (ADR 0034): the stone Wall, the Trellis on it, or a Catalogue Oak. Other Habits ignore it. */
  host: ViewerHost;
  /** A Climber's Climber Mode. Other Habits ignore it. */
  mode: ClimberMode;
}

/** The Viewer's Host picker: a Climber on the Wall (default), the Trellis, or a Tree (a Catalogue Oak). */
export type ViewerHost = 'wall' | 'trellis' | 'tree';
export const VIEWER_HOSTS: readonly ViewerHost[] = ['wall', 'trellis', 'tree'];

/** What the Viewer shows when the query string says nothing (summer like the pre-rendered images, midday). */
export const VIEWER_DEFAULTS = { seed: SPECIES_PAGE_SEED, growth: 1, season: 0.37, timeOfDay: 12, wind: true, fruit: true, flowers: true, snow: 0, host: 'wall', mode: 'auto' } as const;

/** A number parameter, or undefined when it is missing or not a finite number. */
function numberParam(params: URLSearchParams, name: string): number | undefined {
  const raw = params.get(name);
  if (raw === null || raw.trim() === '') return undefined;
  const value = Number(raw);
  return Number.isFinite(value) ? value : undefined;
}

/** A '1' / '0' parameter, or undefined when it is missing or anything else. */
function flagParam(params: URLSearchParams, name: string): boolean | undefined {
  const raw = params.get(name);
  return raw === '1' ? true : raw === '0' ? false : undefined;
}

/** A parameter that must be one of `values`, or undefined. */
function oneOf<T extends string>(params: URLSearchParams, name: string, values: readonly T[]): T | undefined {
  const raw = params.get(name);
  return values.find((value) => value === raw);
}

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

/** The Viewer state in `search`; `style` is the fallback Style (the remembered Style). */
export function parseViewerState(search: string, page: { species: SpeciesName; style: StyleName }): ViewerState {
  const params = new URLSearchParams(search);
  const style = params.get('style');
  const seed = numberParam(params, 'seed');
  const growth = numberParam(params, 'growth');
  const season = numberParam(params, 'season');
  const time = numberParam(params, 'time');
  const snow = numberParam(params, 'snow');
  return {
    species: page.species,
    style: isStyle(style) ? style : page.style,
    seed: seed !== undefined && seed >= 0 ? Math.floor(seed) : VIEWER_DEFAULTS.seed,
    growth: growth === undefined ? VIEWER_DEFAULTS.growth : clamp(growth, 0, 1),
    season: season === undefined ? VIEWER_DEFAULTS.season : wrapSeason(season),
    timeOfDay: time === undefined ? VIEWER_DEFAULTS.timeOfDay : clamp(time, 0, 24),
    wind: flagParam(params, 'wind') ?? VIEWER_DEFAULTS.wind,
    fruit: flagParam(params, 'fruit') ?? VIEWER_DEFAULTS.fruit,
    flowers: flagParam(params, 'flowers') ?? VIEWER_DEFAULTS.flowers,
    snow: snow === undefined ? VIEWER_DEFAULTS.snow : clamp(snow, 0, 1),
    host: oneOf(params, 'host', VIEWER_HOSTS) ?? VIEWER_DEFAULTS.host,
    mode: oneOf(params, 'mode', CLIMBER_MODES) ?? VIEWER_DEFAULTS.mode,
  };
}

/**
 * The query string (with '?') that restores `state` on its Species Page: the Style always (so the
 * link shows it whatever the visitor's remembered Style), every other value only when not the default.
 */
export function viewerSearch(state: ViewerState): string {
  const params = new URLSearchParams({ style: state.style });
  const d = VIEWER_DEFAULTS;
  if (state.seed !== d.seed) params.set('seed', String(state.seed));
  if (decimal(state.growth) !== decimal(d.growth)) params.set('growth', decimal(state.growth));
  if (decimal(state.season) !== decimal(d.season)) params.set('season', decimal(state.season));
  if (decimal(state.timeOfDay) !== decimal(d.timeOfDay)) params.set('time', decimal(state.timeOfDay));
  if (state.wind !== d.wind) params.set('wind', state.wind ? '1' : '0');
  if (state.fruit !== d.fruit) params.set('fruit', state.fruit ? '1' : '0');
  if (state.flowers !== d.flowers) params.set('flowers', state.flowers ? '1' : '0');
  if (decimal(state.snow) !== decimal(d.snow)) params.set('snow', decimal(state.snow));
  if (state.host !== d.host) params.set('host', state.host);
  if (state.mode !== d.mode) params.set('mode', state.mode);
  return `?${params}`;
}

/** The largest Seed New Seed picks (short enough to read in a URL). */
const MAX_NEW_SEED = 99999;

/** A random number in 0..1 (not seeded: New Seed should surprise). */
const randomUnit = () => crypto.getRandomValues(new Uint32Array(1))[0]! / 2 ** 32;

/** A Seed for New Seed: a whole number from 1 to 99999 (`random` in 0..1), never `current`. */
export function newSeed(current: number, random: () => number = randomUnit): number {
  const seed = 1 + Math.floor(random() * MAX_NEW_SEED);
  return seed !== current ? seed : (seed % MAX_NEW_SEED) + 1;
}

/** How grown a tree is, for the Growth slider: 'Sapling', '40% grown', 'Fully grown'. */
export function growthLabel(growth: number): string {
  const percent = Math.round(growth * 100);
  return percent <= 0 ? 'Sapling' : percent >= 100 ? 'Fully grown' : `${percent}% grown`;
}

/** How much snow lies on the tree, for the Snow Cover slider: 'No snow', '60% snow', 'Full snow'. */
export function snowLabel(snow: number): string {
  const percent = Math.round(snow * 100);
  return percent <= 0 ? 'No snow' : percent >= 100 ? 'Full snow' : `${percent}% snow`;
}

const SEASON_NAMES = ['Spring', 'Summer', 'Autumn', 'Winter'] as const;

/** The Season's name, for the Season slider: each quarter of the year from the first day of spring. */
export function seasonLabel(season: number): string {
  return SEASON_NAMES[Math.min(Math.floor(wrapSeason(season) * 4), 3)]!;
}
