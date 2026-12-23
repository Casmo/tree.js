// Style.apply (ADR 0005): a Style turns a Style-neutral Species (or an existing Tree Definition)
// into a complete Tree Definition by choosing only the look: shading, polygon detail, how the
// Leaf Type and Bark Type are drawn, and textures. Shape fields pass through untouched and every Style draws at real size
// unless a Target Height is asked for (ADR 0028, ./target-height.ts); a Fantasy Style also sets Twist and
// brings its own colours (ADR 0017, ./fantasy.ts), and Stylized Painterly sets Enchanted's Twist only (ADR 0018).
import { extendDefinition, parseDefinition, type DefinitionPatch } from '../definition/parse';
import {
  CURRENT_SCHEMA_VERSION,
  type BarkMaterialDefinition,
  type BranchLevelDefinition,
  type ClimberBlock,
  type FlowersDefinition,
  type InnerGlowDefinition,
  type MaterialFeatures,
  type BarkType,
  type FlowerType,
  type FruitType,
  type LeavesDefinition,
  type LeafMaterialDefinition,
  type LeafShape,
  type LeafType,
  type TreeForm,
  type PlantDefinition,
  type PlantDefinitionInput,
  type DefinitionOf,
  type Habit,
  type TreeDefinition,
} from '../definition/types';
import { present, speciesHabitBlock, type SpeciesHabitBlock } from '../species/habit-block';
import { parseSpecies } from '../species/parse';
import type { SpeciesBarkDefinition, SpeciesDefinition, SpeciesDefinitionInput, SpeciesFoliageDefinition } from '../species/types';
import { styleOfShading, styleShading, type StyleName } from './names';
import { materialFeaturesOf, SUGGESTED_MATERIAL_FEATURES } from './material-features';
import { BARK_TEXTURES, LEAF_TEXTURES } from './realistic/textures';
import { COARSE_SIDES } from '../generator/fruit';
import { applyTargetHeight, type TargetHeight } from './target-height';
import { applyFantasy, applyTwist, type FantasyRecipe, type FantasyTwistRecipe } from './fantasy';
import { WHIMSICAL } from './whimsical/recipe';
import { ENCHANTED } from './enchanted/recipe';
import { BARK_TEXTURE as VEINED_BARK, LEAF_TEXTURES as GLOWING_LEAVES } from './enchanted/textures';
import { BARK_TEXTURES as PAINTED_BARK, LEAF_TEXTURES as SPRAY_TEXTURES } from './painterly/textures';
import { STYLIZED_PAINTERLY_TWIST } from './stylized-painterly/recipe';

/** Polygon detail of one tree part. */
interface Detail {
  sides: number;
  sections: number;
}

/** How a Style draws one Leaf Type. */
interface LeafLook {
  shape: LeafShape;
  /** Leaves per terminal branch at density 1 (count = round(density × this)). */
  perDensity: number;
  /** Leaf size = the Species' real leaf-spray size × this. */
  sizeScale: number;
  material: LeafMaterialDefinition;
  /** `shape: 'mass'` only: how many Leaf Masses (`leaves.masses`) and their layering (`leaves.massLayering`). */
  masses?: Pick<LeavesDefinition, 'masses' | 'massLayering'>;
  /**
   * On a Climber (ADR 0028), whose leaves are counted per metre of Strand: its leaf size = one real leaf × `size`,
   * its leaf spacing (`climber.leafSpacing`) = the Species' × `spacing`. Bigger shapes come fewer per metre.
   */
  climber: { size: number; spacing: number };
  /**
   * On a Shrub: its leaf size × this (absent = as on a Tree). Solid clumps and puffs sized for a tree crown would
   * hide a 1.5 m Shrub's Flowers, so they come smaller (as many: a Shrub has many twigs for its size).
   */
  shrub?: number;
}

/** Clumps and puffs on a Shrub: three quarters of their size on a Tree (whose own are lean, to show its branches). */
const SOLID_SHRUB = 0.76;

/** A Climber's Strand detail in a Style (ADR 0028): Side Strands are drawn one step coarser by the Generator. */
interface StrandDetail {
  /** Faces around a Leader (`climber.sides`). */
  sides: number;
  /** Sections per metre of Leader (`climber.sections`). */
  sections: number;
}

/** The trunk's detail, plus the extra rings in its Root Flare (`trunk.flareSections`). */
interface TrunkDetail extends Detail {
  flareSections: number;
}

/** Everything a Style decides about a tree: its look (its shading is in names.ts). */
interface StyleLook {
  trunk: TrunkDetail;
  /** Detail per branch level; deeper levels reuse the last entry. */
  branches: Detail[];
  bark(type: BarkType): Omit<BarkMaterialDefinition, 'type' | 'color'>;
  leaf(type: LeafType): LeafLook;
  /**
   * Faces around each Fruit (`fruit.sides`) per Fruit Type: few flat facets in low-poly, smooth in the others;
   * 5 or fewer draws the Type coarse (a clematis seedhead becomes a lumpy ball).
   */
  fruitSides(type: FruitType): number;
  /** Whether a Flower Type is drawn coarse (`flowers.coarse`): one vertex per petal around, no dips. */
  coarseFlower(type: FlowerType): boolean;
  /** Detail of each Root (`roots.sides`, `roots.sections`). */
  roots: Detail;
  /** A Climber's Strand detail. */
  strand: StrandDetail;
  /** A Fantasy Style's Twist recipe and colours (ADR 0017); absent for the other Styles. */
  fantasy?: FantasyRecipe;
  /** A Twist recipe alone (no colours): Stylized Painterly's, borrowed from Enchanted. */
  twist?: Record<TreeForm, FantasyTwistRecipe>;
  /**
   * Draws a Species straight: without the Species' own Twist (its natural curves), which needs 3 Sections per
   * Twists, more than the Style's few Sections and triangle budget allow. Low-poly, Stylized and Painterly
   * (which costs about what Stylized does); Realistic draws it, and the Fantasy Styles write their own.
   * A drooping branch drawn in one Section gets the slant of the curve it can't show (ADR 0044).
   */
  straight?: true;
}

/** The Polygon detail of a branch level. */
const detailOf = (look: StyleLook, level: number): Detail => look.branches[Math.min(level, look.branches.length - 1)]!;

const isNeedleLike = (type: LeafType) => type === 'needle' || type === 'scale';
/** The Form of a tree drawn with this Leaf Type: needle and scale foliage is a conifer's. */
const formOfLeafType = (type: LeafType): TreeForm => (isNeedleLike(type) ? 'conifer' : 'broadleaf');
const untexturedLeaf: LeafMaterialDefinition = { roughness: 1, map: null, alphaTest: 0.5 };
const untexturedBark = () => ({ roughness: 1, map: null, normalMap: null });

/** Smooth painted bark per Bark Type (real colours, no normal map): Painterly and Stylized Painterly. */
const paintedBark = (type: BarkType) => ({ roughness: 1, map: PAINTED_BARK[type], normalMap: null });

/**
 * Leaf Masses of painted spray cards (ADR 0014), a spray texture per Leaf Type. One card per leaf:
 * many more leaves than the puffs, but 2 triangles each (puffs have 80). Needle / scale crowns get
 * more masses, wide and flat and stacked in layers (#113), like the Painterly conifer. Shared by
 * Painterly and Stylized Painterly: both draw with the `painted` shading, by which a Definition's
 * Style is recognised (`fromDefinition`), so their leaf looks must be the same.
 */
const paintedLeaf = (type: LeafType): LeafLook => {
  const material = { roughness: 1, map: SPRAY_TEXTURES[type], alphaTest: 0.5 };
  // On a Climber the spray cards (each a few leaves) gather into Host-hugging cushions (ADR 0028).
  const climber = { size: 4, spacing: 2.5 };
  return isNeedleLike(type)
    ? { shape: 'mass', perDensity: 170, sizeScale: 1.15, material, masses: { masses: 12, massLayering: 1.8 }, climber }
    : { shape: 'mass', perDensity: 150, sizeScale: 1.43, material, climber };
};

/** Every Flower Type at full detail. */
const fullFlowers = () => false;
/** Many-flowered Flower Types (racemes, spikes, heads) drawn coarse: one soft shape instead of many florets. */
const softFlowers = (type: FlowerType) => type === 'raceme' || type === 'spike' || type === 'head';
/** Smooth Fruit, a clematis seedhead simplified to a lumpy ball (its curling tails are too fine for the Style). */
const ballSeedheads = (sides: number) => (type: FruitType) => (type === 'seedhead' ? COARSE_SIDES : sides);

// Low-poly and stylized are calibrated so a Species with density 0.5 and leaf-spray size 0.35 m comes
// out close to each Style's own broadleaf / conifer Definitions. Realistic draws far more (cheap, 2
// triangle) cards per twig than its own Definitions: a Species has fewer twigs than the realistic
// generic trees (the low-poly and stylized triangle budgets cap them at about 40-90), so the cards
// have to fill the crown. Deeper branch levels get little detail (twigs are thin and many).
// On a Climber (ADR 0028) each Style draws the same leaf shapes, counted per metre of Strand: solid clumps
// and puffs a few leaves wide and as many times fewer, cards a small spray of a few leaves each (their textures
// are sprays).
const LOOKS = {
  'low-poly': {
    trunk: { sides: 5, sections: 4, flareSections: 2 },
    branches: [{ sides: 4, sections: 2 }, { sides: 3, sections: 1 }],
    bark: untexturedBark,
    fruitSides: () => 4,
    coarseFlower: () => true,
    roots: { sides: 3, sections: 2 },
    strand: { sides: 3, sections: 4 },
    straight: true,
    leaf: (type) =>
      isNeedleLike(type)
        ? { shape: 'needle', perDensity: 14, sizeScale: 1.6, material: untexturedLeaf, climber: { size: 1.6, spacing: 1.6 } }
        : { shape: 'clump', perDensity: 4, sizeScale: 2.3, material: untexturedLeaf, climber: { size: 2.2, spacing: 2.2 }, shrub: SOLID_SHRUB },
  },
  stylized: {
    trunk: { sides: 10, sections: 8, flareSections: 3 },
    branches: [{ sides: 6, sections: 3 }, { sides: 4, sections: 1 }, { sides: 3, sections: 1 }],
    bark: untexturedBark,
    fruitSides: () => 6,
    coarseFlower: softFlowers,
    roots: { sides: 6, sections: 4 },
    strand: { sides: 4, sections: 8 },
    straight: true,
    // All puffs; smaller and denser for needle / scale foliage.
    leaf: (type) =>
      isNeedleLike(type)
        ? { shape: 'puff', perDensity: 8, sizeScale: 1.45, material: untexturedLeaf, climber: { size: 1.6, spacing: 1.6 } }
        : { shape: 'puff', perDensity: 4, sizeScale: 2.45, material: untexturedLeaf, climber: { size: 2, spacing: 1.8 }, shrub: SOLID_SHRUB },
  },
  realistic: {
    trunk: { sides: 12, sections: 10, flareSections: 3 },
    branches: [{ sides: 8, sections: 6 }, { sides: 5, sections: 4 }, { sides: 3, sections: 2 }],
    // A texture per Bark Type and per Leaf Type (scripts/generate-textures.mjs).
    bark: (type) => ({ roughness: 0.95, ...BARK_TEXTURES[type] }),
    fruitSides: () => 9,
    coarseFlower: fullFlowers,
    roots: { sides: 8, sections: 6 },
    strand: { sides: 5, sections: 20 },
    leaf: (type) =>
      isNeedleLike(type)
        ? { shape: 'card', perDensity: 120, sizeScale: 1.7, material: { roughness: 0.7, map: LEAF_TEXTURES[type], alphaTest: 0.4 }, climber: { size: 2, spacing: 1.6 } }
        : { shape: 'card', perDensity: 80, sizeScale: 2.2, material: { roughness: 0.65, map: LEAF_TEXTURES[type], alphaTest: 0.4 }, climber: { size: 3, spacing: 1.8 } },
  },
  painterly: {
    trunk: { sides: 10, sections: 6, flareSections: 3 },
    branches: [{ sides: 6, sections: 3 }, { sides: 4, sections: 1 }, { sides: 3, sections: 1 }],
    bark: paintedBark,
    fruitSides: ballSeedheads(6),
    coarseFlower: softFlowers,
    roots: { sides: 6, sections: 3 },
    strand: { sides: 4, sections: 8 },
    straight: true,
    leaf: paintedLeaf,
  },
  // Stylized's detail (one side fewer on the first branch level: a Corkscrew needs 6 Sections per Twists,
  // ADR 0016); fewer, bigger pom-pom puffs (about half the count at 1.6× the size), smaller and
  // denser for needle / scale foliage. Its Twist recipe and colours: ./whimsical/recipe.ts.
  whimsical: {
    trunk: { sides: 10, sections: 8, flareSections: 3 },
    branches: [{ sides: 5, sections: 3 }, { sides: 4, sections: 1 }, { sides: 3, sections: 1 }],
    bark: untexturedBark,
    fruitSides: ballSeedheads(6),
    coarseFlower: softFlowers,
    roots: { sides: 6, sections: 4 },
    strand: { sides: 4, sections: 8 },
    fantasy: WHIMSICAL,
    leaf: (type) =>
      isNeedleLike(type)
        ? { shape: 'puff', perDensity: 6, sizeScale: 2, material: untexturedLeaf, climber: { size: 1.8, spacing: 1.8 } }
        : { shape: 'puff', perDensity: 2, sizeScale: 5, material: untexturedLeaf, climber: { size: 2.6, spacing: 2.6 }, shrub: 0.5 },
  },
  // Stylized's detail (one side fewer on the first branch level: its Snake adds 3 Sections per Twists,
  // ADR 0015); sparse glowing cards, far fewer than Realistic's so the sinuous branches show through, a
  // glowing texture per Leaf Type and one veined bark. Its Twist recipe, colours and Inner Glow: ./enchanted/recipe.ts.
  enchanted: {
    trunk: { sides: 10, sections: 8, flareSections: 3 },
    branches: [{ sides: 5, sections: 3 }, { sides: 4, sections: 1 }, { sides: 3, sections: 1 }],
    bark: () => ({ roughness: 0.85, map: VEINED_BARK, normalMap: null }),
    fruitSides: () => 6,
    coarseFlower: fullFlowers,
    roots: { sides: 6, sections: 4 },
    strand: { sides: 4, sections: 10 },
    fantasy: ENCHANTED,
    leaf: (type) => {
      const material = { roughness: 0.8, map: GLOWING_LEAVES[type], alphaTest: 0.4 };
      // On a Climber: sparse too, so the snaking Strands show through.
      const climber = { size: 3, spacing: 3.5 };
      return isNeedleLike(type)
        ? { shape: 'card', perDensity: 40, sizeScale: 1.9, material, climber }
        : { shape: 'card', perDensity: 24, sizeScale: 2.4, material, climber };
    },
  },
  // Painterly's look (painted shading, bark and Leaf Masses, the Species' own colours) on Enchanted's
  // shapes: Enchanted's Snake Twist recipe (./stylized-painterly/recipe.ts), one side fewer on the first
  // branch level like Enchanted (its Snake adds 3 Sections per Twists, ADR 0015). Keeps real sizes.
  'stylized-painterly': {
    trunk: { sides: 10, sections: 6, flareSections: 3 },
    branches: [{ sides: 5, sections: 3 }, { sides: 4, sections: 1 }, { sides: 3, sections: 1 }],
    bark: paintedBark,
    fruitSides: ballSeedheads(6),
    coarseFlower: softFlowers,
    roots: { sides: 6, sections: 3 },
    strand: { sides: 4, sections: 8 },
    twist: STYLIZED_PAINTERLY_TWIST,
    leaf: paintedLeaf,
  },
} satisfies Record<StyleName, StyleLook>;

/** What `Style.apply` accepts: a Species (also pre-1.0 Species data, migrated), or a Plant Definition to re-style. */
/** Options of `Style.apply` beyond the look. */
export interface StyleApplyOptions {
  /** Draw the Plant at this Target Height instead of its real size (ADR 0028): a height range `[min, max]` or `{ scale }`. */
  targetHeight?: TargetHeight;
}

export type StyleSource = SpeciesDefinition | SpeciesDefinitionInput | PlantDefinition | PlantDefinitionInput;

/**
 * The Plant Definition `Style.apply` gives for a source: of the source's Habit, as its type says it (a Tree for
 * pre-1.0 Species data, which has no `habit`).
 */
export type StyledDefinition<S> = S extends { habit: infer H extends Habit }
  ? Extract<PlantDefinition, { habit: H }>
  : S extends { schemaVersion: unknown }
    ? DefinitionOf<S>
    : TreeDefinition;

/** The Style-neutral content of a source: every non-look field, plus foliage and bark. */
interface Neutral {
  /** Definition fields that pass through (the Habit Block with its shape and Sculpts, Season, Wind, Flowers, Fruit, ...). */
  base: Record<string, unknown> & SpeciesHabitBlock;
  foliage: SpeciesFoliageDefinition;
  /** A Definition's Ground Tint passes through too: it is not part of a Style's look. */
  bark: SpeciesBarkDefinition & Pick<BarkMaterialDefinition, 'groundTint'>;
  /** A Definition's Material Features pass through too (ADR 0008): they are the app's choice, never a Style's. */
  features: MaterialFeatures;
  /** A Definition's Inner Glow passes through too (ADR 0017); only a Fantasy Style replaces it. */
  innerGlow?: InnerGlowDefinition;
  /** A Definition's Leaf Start (`leaves.growthStart`) passes through too; a Species has none. */
  leafStart?: number;
}

/** The Twist fields of a trunk, Stem or branch level (TwistSettings, plus a branch level's Follow Twist). */
const TWIST_FIELDS = ['twist', 'twists', 'twistStyle', 'spin', 'twistCurve', 'followTwist'] as const;

/** A part without its Twist fields. */
function untwisted<T extends object>(part: T): T {
  const rest = { ...part } as Record<string, unknown>;
  for (const key of TWIST_FIELDS) delete rest[key];
  return rest as unknown as T;
}

/** A Species without its own Twist (for a `straight` Style): its trunk or Stems and branch levels drawn straight. */
function withoutTwist(species: SpeciesDefinition): SpeciesDefinition {
  if (species.habit === 'tree') {
    return { ...species, trunk: untwisted(species.trunk), branches: species.branches.map(untwisted) };
  }
  if (species.habit === 'shrub') {
    return { ...species, stems: untwisted(species.stems), branches: species.branches.map(untwisted) };
  }
  return species;
}

/**
 * How much of a drooping level's gravity a branch of one Section gets. Over many Sections gravity turns a branch
 * little by little, so from end to end it is turned half as far as its tip; one Section takes all of it at once and
 * would fold down (ADR 0044).
 */
const STRAIGHT_DROOP = 0.5;

/** Whether a branch level, drawn with this many Sections in this Style, gets {@link STRAIGHT_DROOP}. */
const droopsStraight = (look: StyleLook, gravity: number | undefined, sections: number) => Boolean(look.straight) && (gravity ?? 0) < 0 && sections === 1;

/** The branch levels of a Definition with the Species' own gravity again (the Style it was drawn in may have changed it). */
function withoutStraightDroop<T extends { branches: BranchLevelDefinition[] }>(block: T, look: StyleLook): T {
  return {
    ...block,
    branches: block.branches.map((level) => (droopsStraight(look, level.gravity, level.sections) ? { ...level, gravity: level.gravity / STRAIGHT_DROOP } : level)),
  };
}

function fromSpecies(species: SpeciesDefinition, style: StyleName): Neutral {
  const { id, name, scientificName, description, season, wind, variation, flowers, fruit, foliage, bark } = species;
  // The Habit Block: the Species' own shape, with no Sculpts yet.
  const block = speciesHabitBlock(species);
  return {
    base: {
      schemaVersion: CURRENT_SCHEMA_VERSION,
      name,
      species: id,
      ...present('scientificName', scientificName),
      ...present('description', description),
      ...block,
      season,
      wind,
      variation,
      ...present('flowers', flowers),
      ...present('fruit', fruit),
    },
    foliage,
    bark,
    features: SUGGESTED_MATERIAL_FEATURES[style],
  };
}

/** Whether two sets of Material Features have the same values. */
function sameFeatures(a: MaterialFeatures, b: MaterialFeatures): boolean {
  const values = ({ crownNormals, boughShading, translucency: t, occlusion }: MaterialFeatures) =>
    [crownNormals, boughShading, t?.strength, t?.edge, t?.ambient, occlusion?.strength];
  const other = values(b);
  return values(a).every((value, i) => value === other[i]);
}

/**
 * The Material Features a Definition gets in the Style `name`: the Style's own suggestion when it still has the
 * suggestion of the Style it was drawn in, else its own (set, or switched off, on purpose).
 */
function restyledFeatures(definition: PlantDefinition, name: StyleName): MaterialFeatures {
  const own = materialFeaturesOf(definition);
  return sameFeatures(own, SUGGESTED_MATERIAL_FEATURES[styleOfShading(definition.materials.shading)]) ? SUGGESTED_MATERIAL_FEATURES[name] : own;
}

function fromDefinition(input: PlantDefinition | PlantDefinitionInput, name: StyleName): Neutral {
  const definition = parseDefinition(input);
  const { leaves, materials, ...base } = definition;
  // Definitions not made by `apply` carry no Leaf / Bark Type: guess them from how they are drawn.
  const leafType = leaves.type ?? (leaves.shape === 'needle' || /needle/.test(materials.leaf.map ?? '') ? 'needle' : 'broad');
  const look: StyleLook = LOOKS[styleOfShading(materials.shading)];
  const source = look.leaf(leafType);
  return {
    // A Climber's leaf spacing and the droop of one-Section branches back to the Species' (the Style it was drawn in scaled them).
    base:
      base.habit === 'climber'
        ? { ...base, climber: { ...base.climber, leafSpacing: base.climber.leafSpacing / source.climber.spacing } }
        : base.habit === 'tree'
          ? { ...base, tree: withoutStraightDroop(base.tree, look) }
          : { ...base, shrub: withoutStraightDroop(base.shrub, look) },
    foliage: {
      type: leafType,
      density: leaves.count / source.perDensity,
      size: leaves.size / LEAF_SIZE[base.habit](source),
      sizeVariation: leaves.sizeVariation,
      start: leaves.start,
      angle: leaves.angle,
    },
    bark: {
      type: materials.bark.type ?? 'furrowed',
      color: materials.bark.color,
      ...present('groundTint', materials.bark.groundTint),
    },
    features: restyledFeatures(definition, name),
    ...present('innerGlow', materials.innerGlow),
    ...present('leafStart', leaves.growthStart),
  };
}

/**
 * How a Style's leaf look scales a Species' foliage size per Habit (ADR 0028): a Tree's by `sizeScale`, a Shrub's
 * by `sizeScale × shrub`, and a Climber's (one real leaf, counted per metre of Strand by `climber.leafSpacing`) by
 * its own `climber.size`.
 */
const LEAF_SIZE: Record<Habit, (leaf: LeafLook) => number> = {
  tree: (leaf) => leaf.sizeScale,
  shrub: (leaf) => leaf.sizeScale * (leaf.shrub || 1),
  climber: (leaf) => leaf.climber.size,
};

/** Flowers drawn coarse or at full detail (`coarse` is left out at full detail). */
function drawFlowers(flowers: FlowersDefinition, coarse: boolean): FlowersDefinition {
  const rest = { ...flowers };
  delete rest.coarse;
  return coarse ? { ...rest, coarse } : rest;
}

function draw(name: StyleName, { base, foliage, bark, features, innerGlow, leafStart }: Neutral): PlantDefinition {
  const look: StyleLook = LOOKS[name];
  const leaf = look.leaf(foliage.type);
  const fruit = base.fruit as PlantDefinition['fruit'];
  const flowers = base.flowers as PlantDefinition['flowers'];
  /** A branch level in this Style: its Polygon detail and, drawn in one Section, its droop as a slant. */
  const drawLevel = <T extends { gravity?: number }>(level: T, i: number) => {
    const detail = detailOf(look, i);
    if (level.gravity === undefined) return { ...level, ...detail };
    const gravity = droopsStraight(look, level.gravity, detail.sections) ? level.gravity * STRAIGHT_DROOP : level.gravity;
    // A Definition with more droop than a Style gives (set by hand) stays within the field's range.
    return { ...level, ...detail, gravity: Math.max(-1, gravity) };
  };
  // A Shrub's thin Stems take the first branch level's detail, and each branch level the next one's (ADR 0028).
  const block =
    base.habit === 'tree'
      ? {
          tree: {
            ...base.tree,
            trunk: { ...base.tree.trunk, ...look.trunk },
            branches: base.tree.branches.map((level, i) => drawLevel(level, i)),
            ...present('roots', base.tree.roots && { ...base.tree.roots, ...look.roots }),
          },
        }
      : base.habit === 'climber'
        ? { climber: { ...base.climber, ...look.strand, leafSpacing: (base.climber as ClimberBlock).leafSpacing * leaf.climber.spacing } }
        : {
          shrub: {
            ...base.shrub,
            stems: { ...base.shrub.stems, ...detailOf(look, 0) },
            branches: base.shrub.branches.map((level, i) => drawLevel(level, i + 1)),
          },
        };
  return parseDefinition({
    ...base,
    ...present('fruit', fruit && { ...fruit, sides: look.fruitSides(fruit.type) }),
    ...present('flowers', flowers && drawFlowers(flowers, look.coarseFlower(flowers.type))),
    ...block,
    leaves: {
      type: foliage.type,
      count: Math.round(foliage.density * leaf.perDensity),
      shape: leaf.shape,
      size: foliage.size * LEAF_SIZE[base.habit](leaf),
      sizeVariation: foliage.sizeVariation,
      start: foliage.start,
      angle: foliage.angle,
      ...leaf.masses,
      ...present('growthStart', leafStart),
    },
    materials: {
      shading: styleShading(name),
      bark: { type: bark.type, color: bark.color, ...look.bark(bark.type), ...present('groundTint', bark.groundTint) },
      leaf: { ...leaf.material, ...present('crownNormals', features.crownNormals), ...present('boughShading', features.boughShading), ...present('translucency', features.translucency) },
      ...present('occlusion', features.occlusion),
      ...present('innerGlow', innerGlow),
    },
  });
}

/**
 * Applies a built-in Style's look to a Species or a Tree Definition (see `PlantStyle.apply`).
 * Pure: never mutates its inputs.
 */
export function applyStyle<S extends StyleSource>(name: StyleName, source: S, overrides?: DefinitionPatch, options?: StyleApplyOptions): StyledDefinition<S> {
  const isDefinition = 'schemaVersion' in source;
  // A Species is validated and migrated to the current Species Version first (ADR 0035).
  const species = isDefinition ? undefined : parseSpecies(source);
  const look: StyleLook = LOOKS[name];
  // A `straight` Style draws a Species without its own Twist (a Definition's Twist passes through, as below).
  const neutral = species
    ? fromSpecies(look.straight ? withoutTwist(species) : species, name)
    : fromDefinition(source as PlantDefinition | PlantDefinitionInput, name);
  // A Climber has no Form: it is drawn as a broadleaf (its Twist comes with the per-Habit Style detail).
  const form = species?.habit === 'tree' ? species.form : formOfLeafType(neutral.foliage.type);
  let definition = draw(name, neutral);
  // A Fantasy Style writes its Twist and colours (ADR 0017), milder for conifers: a Species' Form, or a
  // Definition's from its Leaf Type. Other Styles keep the ones a Fantasy Style wrote: `draw` passes them through.
  const { fantasy, twist } = look;
  if (fantasy) definition = parseDefinition(applyFantasy(fantasy, definition, form));
  // Stylized Painterly writes Enchanted's Twist only and keeps the source's colours and Season.
  if (twist) definition = parseDefinition(applyTwist(twist, definition, form));
  // Every Style draws at real size; a Target Height is opt-in and written into the lengths (ADR 0028).
  if (options?.targetHeight !== undefined) definition = applyTargetHeight(definition, options.targetHeight);
  return (overrides ? extendDefinition(definition, overrides) : definition) as StyledDefinition<S>;
}
