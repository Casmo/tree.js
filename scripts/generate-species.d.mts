// Types for scripts/generate-species.mjs (used by the tests and the gallery scripts).
export const DATA_DIR: string;
/** Kebab-case id -> camelCase export name ('douglas-fir' -> 'douglasFir'). */
export function exportName(id: string): string;
/** The Species files in `dir` (`file` relative to it, e.g. `tree/oak.json`), sorted by id; throws for a duplicate id. */
export function speciesFiles(dir?: string): { id: string; habit: string; file: string }[];
/** Ids of the Species JSON files in `dir` (every Habit), sorted. */
export function speciesIds(dir?: string): string[];
/** Path of a Species' JSON file in `dir` (`<dir>/<habit>/<id>.json`). */
export function speciesPath(id: string, dir?: string): string;
/** The generated sources (file name in src/species/ -> source) for the Species JSON files in `dir`. */
export function speciesSources(dir?: string): Record<string, string>;
