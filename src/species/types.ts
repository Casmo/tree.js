import type {
  BarkType,
  ClimberBlock,
  Habit,
  BranchLevelDefinition,
  CrownOutlineDefinition,
  FlowersDefinition,
  FruitDefinition,
  HexColor,
  LeafType,
  RootsDefinition,
  SeasonProfileDefinition,
  StemsDefinition,
  TreeForm,
  TrunkDefinition,
  VariationDefinition,
  WindResponseDefinition,
} from '../definition/types';

/**
 * A Species' trunk: the shape fields of {@link TrunkDefinition}, without the polygon detail
 * (`sides`, `sections`, `flareSections`), which the Style chooses. Fields beyond the five required ones (e.g. Stems)
 * are optional and default like in a Tree Definition.
 */
export type SpeciesTrunkDefinition = Pick<TrunkDefinition, 'length' | 'radius' | 'taper' | 'lengthVariation' | 'bend'> &
  Partial<Omit<TrunkDefinition, 'sides' | 'sections' | 'flareSections'>>;

/** A Species' branch level: {@link BranchLevelDefinition} (with its Crown Shape curves) without `sides` / `sections`. */
export type SpeciesBranchLevelDefinition = Omit<BranchLevelDefinition, 'sides' | 'sections'>;

/** A Species' foliage, Style-neutral: the Style turns it into leaf shape, count, size and texture. */
export interface SpeciesFoliageDefinition {
  /** Leaf Type. */
  type: LeafType;
  /** How dense the foliage is, 0 (none) .. 1 (very dense); 0.5 is an ordinary crown. */
  density: number;
  /** Real size of one leaf spray (a cluster of leaves on a twig), metres (> 0). */
  size: number;
  /** Seed range: ± this fraction of `size` (0..1). */
  sizeVariation: number;
  /** Where along the terminal branch leaves start, as a fraction of its length (0..1). */
  start: number;
  /** Angle between branch and leaf, degrees (0..180). */
  angle: number;
}

/** A Species' bark, Style-neutral. */
export interface SpeciesBarkDefinition {
  /** Bark Type. */
  type: BarkType;
  /** Bark colour (the tint for textured bark). */
  color: HexColor;
}

/**
 * A Species' Fruit (ADR 0006), copied as is into the Tree Definition's `fruit` block;
 * the Style decides how it is drawn (its shading).
 */
export type SpeciesFruitDefinition = FruitDefinition;

/**
 * A Species' Flowers (ADR 0026), copied as is into the Plant Definition's `flowers` block; the Style decides
 * how each Flower Type is drawn (its shading).
 */
export type SpeciesFlowersDefinition = FlowersDefinition;

/** A Species' Roots (ADR 0007): {@link RootsDefinition} without the polygon detail (`sides`, `sections`), which the Style chooses. */
export type SpeciesRootsDefinition = Omit<RootsDefinition, 'sides' | 'sections'>;

/**
 * A Shrub Species' Stems (ADR 0027): the shape fields of {@link StemsDefinition}, without the polygon detail
 * (`sides`, `sections`), which the Style chooses.
 */
export type SpeciesStemsDefinition = Omit<StemsDefinition, 'sides' | 'sections'>;

/** What every Species has, whatever its Habit. */
interface SpeciesBase {
  /** Kebab-case id, e.g. `'douglas-fir'`, unique across Habits; kept as the Definition's `species`. */
  id: string;
  /** Species Version (`CURRENT_SPECIES_VERSION`): the format of the Species data, apart from a Definition's `schemaVersion`. */
  speciesVersion: 1;
  /** English display name, e.g. `'Douglas Fir'`; becomes the Definition's `name`. */
  name: string;
  /**
   * Scientific Name: the Latin botanical name, e.g. `'Quercus robur'`; kept as the Definition's `scientificName`.
   * Descriptive only (every shipped Species has one); never changes geometry.
   */
  scientificName?: string;
  /** A short description (1-2 sentences) to show with the Species; kept as the Definition's `description`. Descriptive only. */
  description?: string;
  foliage: SpeciesFoliageDefinition;
  bark: SpeciesBarkDefinition;
  /** Optional Flowers. */
  flowers?: SpeciesFlowersDefinition;
  /** Optional Fruit. */
  fruit?: SpeciesFruitDefinition;
  /** Season Profile (tracks beyond the two required ones are optional and default like in a Plant Definition). */
  season: Pick<SeasonProfileDefinition, 'leafColor' | 'leafCoverage'> & Partial<SeasonProfileDefinition>;
  wind: WindResponseDefinition;
  variation: VariationDefinition;
}

/**
 * A Tree Species: a named kind of real tree, described once, Style-neutral (ADR 0005). Plain JSON.
 * A Style turns it into an ordinary, complete Tree Definition: `createPlant(lowPoly.apply(oak), { seed })`.
 * It holds no shading, polygon detail, textures or Style-specific leaf shape / count.
 */
export interface TreeSpeciesDefinition extends SpeciesBase {
  /** Habit: what kind of plant this is. */
  habit: 'tree';
  /** Form: a label for grouping Species; it never changes geometry. */
  form: TreeForm;
  trunk: SpeciesTrunkDefinition;
  /** Branch levels below the trunk, with their Crown Shape curves. */
  branches: SpeciesBranchLevelDefinition[];
  /** Optional Crown Outline: the shape its branches grow out to. */
  crownOutline?: CrownOutlineDefinition;
  /** Optional Roots. */
  roots?: SpeciesRootsDefinition;
}

/**
 * A Shrub Species (ADR 0027): a clump of Stems with branch levels on them, Style-neutral like a Tree Species.
 * It has no Form, trunk or Roots.
 */
export interface ShrubSpeciesDefinition extends SpeciesBase {
  habit: 'shrub';
  /** The clump of Stems, with its Crown Shape outline. */
  stems: SpeciesStemsDefinition;
  /** Branch levels on the Stems, with their Crown Shape curves. */
  branches: SpeciesBranchLevelDefinition[];
}

/** A Species' `climber` block: the Climber Habit Block without its polygon detail (`sides`) and Sculpts. */
export type SpeciesClimberDefinition = Omit<ClimberBlock, 'sides' | 'sculpts'>;

/**
 * A Climber Species (ADR 0024, ADR 0029): how a real climbing plant grows over a Host, Style-neutral. Its
 * foliage `size` is the real size of one leaf. A Style turns it into a Climber Definition.
 */
export interface ClimberSpeciesDefinition extends SpeciesBase {
  habit: 'climber';
  climber: SpeciesClimberDefinition;
}

/** A Species of any Habit (ADR 0035); narrow it on `habit`. */
export type SpeciesDefinition = TreeSpeciesDefinition | ClimberSpeciesDefinition | ShrubSpeciesDefinition;

/** The Species of Habit `H`. */
export type SpeciesOf<H extends Habit> = Extract<SpeciesDefinition, { habit: H }>;

/**
 * Species data as it may be given: also pre-1.0 Species, without `speciesVersion` (version 0) and, being Trees,
 * without `habit`. `parseSpecies` (run by `loadSpecies` and `Style.apply`) migrates it to a {@link SpeciesDefinition}.
 */
export type SpeciesDefinitionInput =
  | (Omit<TreeSpeciesDefinition, 'habit' | 'speciesVersion'> & { habit?: 'tree'; speciesVersion?: number })
  | (Omit<ClimberSpeciesDefinition, 'speciesVersion'> & { speciesVersion?: number })
  | (Omit<ShrubSpeciesDefinition, 'speciesVersion'> & { speciesVersion?: number });
