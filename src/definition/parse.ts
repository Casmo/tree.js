import { MIGRATIONS } from './migrations';
import { isObject, DefinitionError, validateDefinition } from './schema';
import { CURRENT_SCHEMA_VERSION, type DeepPartial, type DefinitionOf, type PlantDefinition, type PlantDefinitionInput } from './types';

export { DefinitionError } from './schema';

/**
 * Turns untrusted input into a complete, valid Plant Definition:
 * - `input` is a Definition object (e.g. parsed JSON) or a JSON string;
 * - older `schemaVersion`s are migrated to {@link CURRENT_SCHEMA_VERSION} (v1-v3 are trees: v3 -> v4 moves their
 *   shape and Sculpts into the `tree` Habit Block);
 * - `habit` is required, with exactly its one Habit Block (missing, extra or mismatched blocks are refused);
 * - missing fields are filled from {@link DEFAULT_DEFINITION} (missing fields of a
 *   `tree.branches[i]` entry from {@link DEFAULT_BRANCH_LEVEL});
 * - every field is validated; unknown fields are rejected.
 * Throws {@link DefinitionError} naming the first bad field (`field`, e.g. `tree.branches[1].angle`).
 * Never mutates `input`.
 */
export function parseDefinition<const I>(input: I): DefinitionOf<I> {
  return parse(input) as DefinitionOf<I>;
}

function parse(input: unknown): PlantDefinition {
  let raw = input;
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw);
    } catch (e) {
      throw new DefinitionError('(root)', `is not valid JSON: ${(e as Error).message}`);
    }
  }
  if (!isObject(raw)) throw new DefinitionError('(root)', 'must be an object');
  const version = raw.schemaVersion;
  if (version === undefined) throw new DefinitionError('schemaVersion', 'is missing');
  if (!Number.isInteger(version) || (version as number) < 1) {
    throw new DefinitionError('schemaVersion', `must be an integer >= 1, got ${JSON.stringify(version)}`);
  }
  if ((version as number) > CURRENT_SCHEMA_VERSION) {
    throw new DefinitionError(
      'schemaVersion',
      `is ${version}, newer than this version of @casmo/tree.js supports (${CURRENT_SCHEMA_VERSION}); upgrade the library`,
    );
  }
  for (let v = version as number; v < CURRENT_SCHEMA_VERSION; v++) raw = MIGRATIONS[v]!(raw as Record<string, unknown>);
  return validateDefinition(raw as Record<string, unknown>);
}

/** Changes to apply on top of a Definition of one Habit: any subset of its fields (arrays replace as a whole). */
export type DefinitionPatchOf<D extends PlantDefinition> = D extends PlantDefinition ? DeepPartial<Omit<D, 'schemaVersion'>> : never;
/** Changes to apply on top of a Definition: any subset of its fields (arrays replace as a whole). */
export type DefinitionPatch = DefinitionPatchOf<PlantDefinition>;

/**
 * Starts from a Definition (e.g. a built-in Style) and changes a few parameters:
 * objects are merged deeply, arrays and values replace. Returns a new, validated Definition.
 *
 * ```ts
 * const tall = extendDefinition(broadleaf, { tree: { trunk: { length: 7 } }, wind: { leaves: 1 } });
 * ```
 */
export function extendDefinition<B extends PlantDefinition | PlantDefinitionInput>(base: B, patch: DefinitionPatchOf<DefinitionOf<B>> | DefinitionPatch): DefinitionOf<B> {
  const parsed = parse(base);
  if (!isObject(patch)) throw new DefinitionError('(root)', 'patch must be an object');
  return parse({ ...merge(parsed as unknown as Record<string, unknown>, patch as Record<string, unknown>), schemaVersion: CURRENT_SCHEMA_VERSION }) as DefinitionOf<B>;
}

function merge(base: Record<string, unknown>, patch: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) continue;
    out[key] = isObject(value) && isObject(base[key]) ? merge(base[key], value) : value;
  }
  return out;
}

/**
 * Fetches a Plant Definition JSON file (e.g. a Tree Editor export) and parses it with
 * {@link parseDefinition}. Rejects with an Error for an HTTP error, or a DefinitionError.
 */
export async function fetchDefinition(url: string | URL, init?: RequestInit): Promise<PlantDefinition> {
  const response = await fetch(url, init);
  if (!response.ok) throw new Error(`Could not load Plant Definition from ${String(url)}: HTTP ${response.status}`);
  return parse(await response.text());
}
