// Species Version (ADR 0035): the Species validator and migration chain, run by the catalogue loader
// (`loadSpecies`) and by `Style.apply`. Kept apart from the catalogue so Style.apply never bundles the Species data.
import { flowersForBlossom } from '../definition/migrations';
import { DefinitionError, isObject, validateDefinition } from '../definition/schema';
import { BARK_TYPES, CURRENT_SCHEMA_VERSION, LEAF_TYPES } from '../definition/types';
import type { SpeciesDefinition } from './types';

/** The Species Version this library writes and reads (`speciesVersion`); a separate number from a Definition's `schemaVersion`. */
export const CURRENT_SPECIES_VERSION = 1;

/** Thrown for an invalid Species; `field` is the path of the bad field, e.g. `branches[1].angle`. */
export class SpeciesError extends Error {
  readonly field: string;
  constructor(id: unknown, field: string, message: string) {
    super(`Invalid Species${typeof id === 'string' && id !== '' ? ` "${id}"` : ''}: ${field} ${message}`);
    this.name = 'SpeciesError';
    this.field = field;
  }
}

type Raw = Record<string, unknown>;

/**
 * Species migrations: `SPECIES_MIGRATIONS[n]` turns a raw Species at Species Version `n` into one at `n + 1`.
 * To change the Species format: bump CURRENT_SPECIES_VERSION, add `SPECIES_MIGRATIONS[old]` and a test.
 */
export const SPECIES_MIGRATIONS: Record<number, (input: Raw) => Raw> = {
  /**
   * Pre-1.0 (version 0, no `speciesVersion`) -> 1: every Species was a tree, so a missing `habit` is `'tree'`, and
   * its blossom leaf recolour becomes Flowers of type `blossom`, as in a Definition (ADR 0026).
   */
  0: (input) => ({ ...input, ...flowersForBlossom(input.season), habit: input.habit ?? 'tree', speciesVersion: 1 }),
};

const FORMS = ['broadleaf', 'conifer'];
/** The fields every Species has, whatever its Habit (the optional ones included). */
const COMMON_FIELDS = ['id', 'name', 'scientificName', 'description', 'habit', 'speciesVersion', 'foliage', 'bark', 'flowers', 'fruit', 'season', 'wind', 'variation'];
const COMMON_REQUIRED = ['id', 'name', 'habit', 'speciesVersion', 'foliage', 'bark', 'season', 'wind', 'variation'];
/** Each Habit's own Species fields (its shape): all of them, and the required ones. */
const HABIT_FIELDS: Record<SpeciesDefinition['habit'], { fields: string[]; required: string[] }> = {
  tree: { fields: ['form', 'trunk', 'branches', 'roots'], required: ['form', 'trunk', 'branches'] },
  climber: { fields: ['climber'], required: ['climber'] },
  shrub: { fields: ['stems', 'branches'], required: ['stems', 'branches'] },
};
/** A Climber Species' polygon detail: the Style chooses it, so a Species never has it. */
const CLIMBER_DETAIL = ['sides'];
const TRUNK_REQUIRED = ['length', 'radius', 'taper', 'lengthVariation', 'bend'];
const STEMS_REQUIRED = ['count', 'length', 'lengthVariation', 'radius', 'taper', 'bend', 'clumpRadius', 'fan', 'arch'];
const BRANCH_REQUIRED = ['count', 'start', 'end', 'angle', 'angleVariation', 'spiral', 'length', 'lengthVariation', 'radius', 'taper', 'bend', 'gravity'];
/** Polygon detail: the Style chooses it, so a Species never has it. */
const TRUNK_DETAIL = ['sides', 'sections', 'flareSections'];
const PART_DETAIL = ['sides', 'sections'];
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const show = (v: unknown) => (v === undefined ? 'undefined' : JSON.stringify(v));
const list = (values: readonly string[]) => values.map((v) => `"${v}"`).join(', ');

/**
 * Turns untrusted Species data (an object or a JSON string) into a valid Species at {@link CURRENT_SPECIES_VERSION}:
 * - a Species without `speciesVersion` is pre-1.0 (version 0); a missing `habit` there means Tree;
 * - older Species Versions are migrated, a newer one is refused ("upgrade the library");
 * - every field is validated (shape, Season, Wind, Flowers and Fruit with the Plant Definition's own rules), unknown fields
 *   and polygon detail (`sides`, `sections`: the Style's choice) are refused.
 * Throws {@link SpeciesError} naming the first bad field. Never mutates `input`; returns a fresh object.
 */
export function parseSpecies(input: unknown): SpeciesDefinition {
  let raw = input;
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw);
    } catch (e) {
      throw new SpeciesError(undefined, '(root)', `is not valid JSON: ${(e as Error).message}`);
    }
  }
  if (!isObject(raw)) throw new SpeciesError(undefined, '(root)', 'must be an object');
  const fail = (field: string, message: string): never => {
    throw new SpeciesError((raw as Raw).id, field, message);
  };
  const version = raw.speciesVersion ?? 0;
  if (!Number.isInteger(version) || (version as number) < 0) fail('speciesVersion', `must be an integer >= 0, got ${show(version)}`);
  if ((version as number) > CURRENT_SPECIES_VERSION) {
    fail('speciesVersion', `is ${show(version)}, newer than this version of @casmo/tree.js supports (${CURRENT_SPECIES_VERSION}); upgrade the library`);
  }
  let species: Raw = structuredClone(raw);
  for (let v = version as number; v < CURRENT_SPECIES_VERSION; v++) species = SPECIES_MIGRATIONS[v]!(species);
  validate(species, fail);
  return species as unknown as SpeciesDefinition;
}

function validate(species: Raw, fail: (field: string, message: string) => never): void {
  const { id, name, habit, form } = species;
  if (species.habit === undefined) fail('habit', 'is missing');
  if (!Object.hasOwn(HABIT_FIELDS, habit as string)) fail('habit', `must be one of ${list(Object.keys(HABIT_FIELDS))}, got ${show(habit)}`);
  const own = HABIT_FIELDS[habit as SpeciesDefinition['habit']];
  for (const key of Object.keys(species)) if (!COMMON_FIELDS.includes(key) && !own.fields.includes(key)) fail(key, `is not a known field${habit === 'tree' ? '' : ` of a ${habit as string} Species`}`);
  for (const key of [...COMMON_REQUIRED, ...own.required]) if (species[key] === undefined) fail(key, 'is missing');
  if (typeof id !== 'string' || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id)) fail('id', `must be a kebab-case id like "douglas-fir", got ${show(id)}`);
  if (typeof name !== 'string' || name.trim() === '') fail('name', `must be a non-empty string, got ${show(name)}`);
  for (const key of ['scientificName', 'description']) {
    if (species[key] !== undefined && typeof species[key] !== 'string') fail(key, `must be a string, got ${show(species[key])}`);
  }
  if (species.speciesVersion !== CURRENT_SPECIES_VERSION) fail('speciesVersion', `must be ${CURRENT_SPECIES_VERSION}, got ${show(species.speciesVersion)}`);
  if (habit === 'tree' && !FORMS.includes(form as string)) fail('form', `must be one of ${list(FORMS)}, got ${show(form)}`);
  checkObject(species, 'foliage', {
    type: (v) => LEAF_TYPES.includes(v as never) || `one of ${list(LEAF_TYPES)}`,
    density: (v) => (isNum(v) && v >= 0 && v <= 1) || 'a number from 0 to 1',
    size: (v) => (isNum(v) && v > 0) || 'a number > 0',
    sizeVariation: (v) => (isNum(v) && v >= 0 && v <= 1) || 'a number from 0 to 1',
    start: (v) => (isNum(v) && v >= 0 && v <= 1) || 'a number from 0 to 1',
    angle: (v) => (isNum(v) && v >= 0 && v <= 180) || 'a number from 0 to 180',
  }, fail);
  checkObject(species, 'bark', {
    type: (v) => BARK_TYPES.includes(v as never) || `one of ${list(BARK_TYPES)}`,
    color: (v) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)) || 'a colour like "#6b4a2b"',
  }, fail);
  const { trunk, stems, branches, roots, climber } = species;
  if (isObject(climber)) {
    for (const key of CLIMBER_DETAIL) if (climber[key] !== undefined) fail(`climber.${key}`, 'is polygon detail, which the Style chooses; a Species has none');
    if (climber.sculpts !== undefined) fail('climber.sculpts', 'is not a known field: Sculpts belong to a Plant Definition, never a Species');
  }
  if (isObject(stems)) {
    for (const key of STEMS_REQUIRED) if (stems[key] === undefined) fail(`stems.${key}`, 'is missing');
    for (const key of PART_DETAIL) if (stems[key] !== undefined) fail(`stems.${key}`, 'is polygon detail, which the Style chooses; a Species has none');
  }
  if (isObject(trunk)) {
    for (const key of TRUNK_REQUIRED) if (trunk[key] === undefined) fail(`trunk.${key}`, 'is missing');
    for (const key of TRUNK_DETAIL) if (trunk[key] !== undefined) fail(`trunk.${key}`, 'is polygon detail, which the Style chooses; a Species has none');
  }
  if (Array.isArray(branches)) {
    branches.forEach((level, i) => {
      if (!isObject(level)) return;
      for (const key of BRANCH_REQUIRED) if (level[key] === undefined) fail(`branches[${i}].${key}`, 'is missing');
      for (const key of PART_DETAIL) if (level[key] !== undefined) fail(`branches[${i}].${key}`, 'is polygon detail, which the Style chooses; a Species has none');
    });
  }
  if (isObject(roots)) {
    for (const key of PART_DETAIL) if (roots[key] !== undefined) fail(`roots.${key}`, 'is polygon detail, which the Style chooses; a Species has none');
  }
  // The shape, Season, Wind, variation and Fruit follow the Plant Definition's rules: check them as the
  // Definition the Species becomes (with a placeholder polygon detail), and name the Species' field.
  const detail = { sides: 3, sections: 1 };
  const withDetail = (part: unknown) => (isObject(part) ? { ...part, ...detail } : part);
  const levels = Array.isArray(branches) ? branches.map(withDetail) : branches;
  const block =
    habit === 'tree'
      ? { tree: { trunk: withDetail(trunk), branches: levels, ...(roots === undefined ? {} : { roots }), sculpts: [] } }
      : habit === 'climber'
        ? { climber: isObject(climber) ? { ...climber, sides: 3, sculpts: [] } : climber }
        : { shrub: { stems: withDetail(stems), branches: levels, sculpts: [] } };
  try {
    validateDefinition({
      schemaVersion: CURRENT_SCHEMA_VERSION,
      habit,
      name,
      ...block,
      season: species.season,
      wind: species.wind,
      variation: species.variation,
      ...(species.flowers === undefined ? {} : { flowers: species.flowers }),
      ...(species.fruit === undefined ? {} : { fruit: species.fruit }),
    });
  } catch (error) {
    if (!(error instanceof DefinitionError)) throw error;
    const field = error.field.replace(/^(tree|shrub)\./, '');
    fail(field, error.message.slice(`Invalid Plant Definition: ${error.field} `.length));
  }
}

/** Checks a required object field with exactly these keys, each with its own test (true, or what it must be). */
function checkObject(species: Raw, key: string, fields: Record<string, (v: unknown) => true | string>, fail: (field: string, message: string) => never): void {
  const value = species[key];
  if (!isObject(value)) fail(key, `must be an object, got ${show(value)}`);
  const object = value as Raw;
  for (const field of Object.keys(object)) if (!(field in fields)) fail(`${key}.${field}`, 'is not a known field');
  for (const [field, test] of Object.entries(fields)) {
    if (object[field] === undefined) fail(`${key}.${field}`, 'is missing');
    const ok = test(object[field]);
    if (ok !== true) fail(`${key}.${field}`, `must be ${ok}, got ${show(object[field])}`);
  }
}
