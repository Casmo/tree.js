// A Species' shape as the Habit Block of the Plant Definition it becomes (ADR 0035), shared by `Style.apply`
// (which makes the Definition) and `parseSpecies` (which validates the Species as that Definition).
import { isObject } from '../definition/schema';

/** `{ [key]: value }` for an optional field that is present, `{}` when it is absent (to spread). */
export function present<K extends string, V>(key: K, value: V | undefined): { [P in K]?: V } {
  return value === undefined ? {} : ({ [key]: value } as { [P in K]?: V });
}

/** The shape fields of a Species (any Habit; unchecked while it is being validated). */
export interface SpeciesShape {
  habit?: unknown;
  trunk?: unknown;
  stems?: unknown;
  branches?: unknown;
  crownOutline?: unknown;
  roots?: unknown;
  climber?: unknown;
}

/** A Species' Habit Block: `habit` plus the block named after it, with no Sculpts yet. */
export type SpeciesHabitBlock =
  | { habit: 'tree'; tree: { trunk: object; branches: object[]; crownOutline?: object; roots?: object; sculpts: object[] } }
  | { habit: 'climber'; climber: object }
  | { habit: 'shrub'; shrub: { stems: object; branches: object[]; sculpts: object[] } };

/**
 * A Species' shape as a Habit Block: its trunk (a Shrub's Stems), branch levels and Roots, or its Climber
 * fields, with no Sculpts. `detail` is merged into the Stems and every branch level, `climberDetail` into the
 * Climber fields (a Species has no polygon detail; the Style adds it). Fields that are not objects pass as they
 * are, so a validator still sees them.
 */
export function speciesHabitBlock(species: SpeciesShape, detail: object = {}, climberDetail: object = {}): SpeciesHabitBlock {
  const withDetail = (part: unknown) => (isObject(part) ? { ...part, ...detail } : part) as object;
  const levels = (Array.isArray(species.branches) ? species.branches.map(withDetail) : species.branches) as object[];
  if (species.habit === 'climber') {
    const { climber } = species;
    return { habit: 'climber', climber: isObject(climber) ? { ...climber, ...climberDetail, sculpts: [] } : (climber as object) };
  }
  if (species.habit === 'shrub') return { habit: 'shrub', shrub: { stems: withDetail(species.stems), branches: levels, sculpts: [] } };
  return { habit: 'tree', tree: { trunk: withDetail(species.trunk), branches: levels, sculpts: [], ...present('crownOutline', species.crownOutline as object | undefined), ...present('roots', species.roots as object | undefined) } };
}
