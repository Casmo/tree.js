// Types for scripts/generate-species.mjs (used by the tests and the gallery scripts).
export const DATA_DIR: string;
/** Kebab-case id -> camelCase export name ('douglas-fir' -> 'douglasFir'). */
export function exportName(id: string): string;
/** Ids of the Species JSON files in `dir`, sorted. */
export function speciesIds(dir?: string): string[];
/** The generated sources (file name in src/species/ -> source) for the Species JSON files in `dir`. */
export function speciesSources(dir?: string): Record<string, string>;
