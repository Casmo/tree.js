/**
 * Schema migrations. `MIGRATIONS[n]` turns a raw (unvalidated) schemaVersion `n` object into
 * a raw schemaVersion `n + 1` object. Migrations run in order before defaults and validation,
 * so they only need to move/rename what changed; missing fields are defaulted afterwards.
 *
 * To change the format: bump CURRENT_SCHEMA_VERSION, add `MIGRATIONS[old]`, and add a
 * fixture in test/fixtures/definition-v<old>.json with a test.
 */
import { coneCurve } from './crown-shape';
import { DEFAULT_BRANCH_LEVEL, DEFAULT_DEFINITION } from './defaults';
import { DefinitionError } from './schema';

type Raw = Record<string, unknown>;

export const MIGRATIONS: Record<number, (input: Raw) => Raw> = {
  /**
   * v1 -> v2: `bark` moved into `materials.bark`; branches, leaves, Season Profile, Wind,
   * variation and sculpts were added. A v1 tree was a bare trunk, so it keeps no branches
   * and no leaves (same tree as before).
   */
  1: (input) => {
    const { bark, ...rest } = input;
    return {
      ...rest,
      schemaVersion: 2,
      branches: [],
      leaves: { count: 0 },
      ...(bark === undefined ? {} : { materials: { bark } }),
    };
  },
  /**
   * v2 -> v3: `form` is removed (ADR 0004). A conifer's cone becomes a Crown Shape length curve on
   * the first branch level (identical tree); a broadleaf just drops `form`. Unknown `form` values are
   * kept so validation reports them.
   */
  2: (input) => {
    const { form, ...rest } = input;
    const out: Raw = { ...rest, schemaVersion: 3 };
    if (form !== undefined && form !== 'broadleaf' && form !== 'conifer') out.form = form;
    if (form !== 'conifer') return out;
    // A v2 Definition without `branches` grew the default levels; make them explicit to curve the first.
    const branches = Array.isArray(rest.branches) ? rest.branches : DEFAULT_DEFINITION.tree.branches.map((b) => ({ ...b }));
    if (branches.length === 0) return out;
    const [first, ...deeper] = branches as unknown[];
    if (typeof first !== 'object' || first === null || Array.isArray(first)) return out; // validation reports it
    const level = first as Raw;
    const start = typeof level.start === 'number' ? level.start : DEFAULT_BRANCH_LEVEL.start;
    return { ...out, branches: [{ ...level, lengthProfile: coneCurve(start) }, ...deeper] };
  },
  /**
   * v3 -> v4 (ADR 0035): every v3 Definition is a tree. It gets `habit: 'tree'`, its shape (`trunk`, `branches`,
   * `roots`) and its `sculpts` move into the `tree` Habit Block, and the Sculpt action `delete` is now `cut`.
   * The blossom leaf recolour (`season.blossom` / `blossomColor`) becomes Flowers of type `blossom` (ADR 0026).
   * `styleScale` is dropped (ADR 0028): its lengths are already scaled, so a Painterly-sized tree stays small.
   * Missing fields stay missing (defaulted afterwards); anything malformed is moved as is so validation reports it.
   */
  3: (input) => {
    for (const key of ['habit', 'tree']) {
      if (input[key] !== undefined) throw new DefinitionError(key, `is not a field of Schema Version 3; a Definition with a Habit Block has schemaVersion 4`);
    }
    const { trunk, branches, roots, sculpts, ...look } = input;
    delete look.styleScale;
    const tree: Raw = {};
    if (trunk !== undefined) tree.trunk = trunk;
    if (branches !== undefined) tree.branches = branches;
    if (roots !== undefined) tree.roots = roots;
    if (sculpts !== undefined) tree.sculpts = Array.isArray(sculpts) ? sculpts.map(cutForDelete) : sculpts;
    return { ...look, ...flowersForBlossom(look.season), schemaVersion: 4, habit: 'tree', tree };
  },
};

/** A v3 `delete` Sculpt as a v4 `cut` (ADR 0035: one verb on every Habit). */
function cutForDelete(sculpt: unknown): unknown {
  const isDelete = typeof sculpt === 'object' && sculpt !== null && (sculpt as Raw).action === 'delete';
  return isDelete ? { ...(sculpt as Raw), action: 'cut' } : sculpt;
}

/**
 * A v3 Season Profile's blossom as v4 Flowers (ADR 0026): a blossom track with any bloom gives a `flowers`
 * block of type `blossom` (its other fields defaulted) with the track as the flower amount and the blossom
 * colour as the flower colour. An all-zero or missing blossom gives no Flowers; both fields are dropped.
 * A malformed track is moved as is so validation reports it.
 */
export function flowersForBlossom(season: unknown): Raw {
  if (typeof season !== 'object' || season === null || Array.isArray(season)) return {};
  const { blossom, blossomColor, ...rest } = season as Raw;
  const blooms = !Array.isArray(blossom) || blossom.length === 0 || blossom.some((key) => !(typeof key === 'object' && key !== null && (key as Raw).value === 0));
  if (blossom === undefined || !blooms) return { season: rest };
  const flowerColor = blossomColor === undefined ? {} : { flowerColor: [{ t: 0, value: blossomColor }] };
  return { flowers: { type: 'blossom' }, season: { ...rest, flowers: blossom, ...flowerColor } };
}
