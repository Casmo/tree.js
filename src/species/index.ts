// @casmo/tree.js/species: the Species collection (ADR 0005, ADR 0035). One named camelCase export per Species
// (tree-shakeable: each Species is its own module), `loadSpecies(id)` for picking one at runtime, `SPECIES_NAMES`
// and `speciesNames(habit)` for listing them, all or one Habit's. Every Species is also shipped as plain JSON:
// `@casmo/tree.js/species/<habit>/<id>.json`.
//   import { oak } from '@casmo/tree.js/species';
//   createPlant(lowPoly.apply(oak), { seed: 42 });
// The data lives in src/species/data/<habit>/<id>.json (ids unique across Habits); catalog.ts and loaders.ts are
// generated from it (`npm run species`).
import type { Habit } from '../definition/types';
import { SPECIES_HABITS, SPECIES_LOADERS, type SpeciesName } from './loaders';
import { parseSpecies } from './parse';
import type { SpeciesDefinition } from './types';

export * from './catalog';
export { CURRENT_SPECIES_VERSION, parseSpecies, SpeciesError } from './parse';
export { SPECIES_HABITS };
export type { SpeciesName };
export type * from './types';

/** Id of a Species of Habit `H` in the collection, e.g. `SpeciesNameOf<'tree'>`. */
export type SpeciesNameOf<H extends Habit> = { [K in SpeciesName]: (typeof SPECIES_HABITS)[K] extends H ? K : never }[SpeciesName];

/** Ids of all Species in the collection (kebab-case), sorted. Pure, so an app importing one Species drops the loaders. */
export const SPECIES_NAMES = /* @__PURE__ */ Object.keys(SPECIES_LOADERS) as SpeciesName[];

/**
 * The catalogue: ids of every Species (sorted), or only those of one Habit (`speciesNames('tree')`).
 * Knows each Species' Habit without loading it.
 */
export function speciesNames(): SpeciesName[];
export function speciesNames<H extends Habit>(habit: H): SpeciesNameOf<H>[];
export function speciesNames(habit?: Habit): SpeciesName[] {
  return SPECIES_NAMES.filter((id) => habit === undefined || SPECIES_HABITS[id] === habit);
}

/**
 * Downloads a Species (dynamic import) and resolves to it, validated and migrated to the current Species Version
 * (`parseSpecies`). Rejects for an unknown id.
 */
export async function loadSpecies<N extends SpeciesName>(id: N): Promise<SpeciesOf<N>> {
  const load = Object.hasOwn(SPECIES_LOADERS, id) ? SPECIES_LOADERS[id] : undefined;
  if (!load) throw new Error(`Unknown tree.js Species "${id}". Species: ${SPECIES_NAMES.join(', ')}.`);
  return parseSpecies((await load()).default) as SpeciesOf<N>;
}

/** The Species of an id, narrowed to its Habit (`SpeciesOf<'oak'>` is a Tree Species). */
export type SpeciesOf<N extends SpeciesName> = Extract<SpeciesDefinition, { habit: (typeof SPECIES_HABITS)[N] }>;
