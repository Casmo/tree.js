// Style.apply (ADR 0005): a Style turns a Style-neutral Species (or an existing Tree Definition)
// into a complete Tree Definition by choosing only the look: shading, polygon detail, how the
// Leaf Type and Bark Type are drawn, and textures. Shape fields pass through untouched and every Style draws at real size
// unless a Target Height is asked for (ADR 0028, ./target-height.ts); a Fantasy Style also sets Twist and
// brings its own colours (ADR 0017, ./fantasy.ts), and Stylized Painterly sets Enchanted's Twist only (ADR 0018).
import { extendDefinition, parseDefinition, type DefinitionPatch } from '../definition/parse';
import {
  CURRENT_SCHEMA_VERSION,
  type BarkMaterialDefinition,
  type InnerGlowDefinition,
  type MaterialFeatures,
  type BarkType,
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
import { parseSpecies } from '../species/parse';
import type { SpeciesBarkDefinition, SpeciesDefinition, SpeciesDefinitionInput, SpeciesFoliageDefinition } from '../species/types';
import { styleOfShading, styleShading, type StyleName } from './names';
import { materialFeaturesOf } from './material-features';
import { BARK_TEXTURES, LEAF_TEXTURES } from './realistic/textures';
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
  /** Faces around each Fruit (`fruit.sides`): few flat facets in low-poly, smooth in the others. */
  fruitSides: number;
  /** Detail of each Root (`roots.sides`, `roots.sections`). */
  roots: Detail;
  /** Faces around a Climber's Strand (`climber.sides`). */
  strandSides: number;
  /** A Fantasy Style's Twist recipe and colours (ADR 0017); absent for the other Styles. */
  fantasy?: FantasyRecipe;
  /** A Twist recipe alone (no colours): Stylized Painterly's, borrowed from Enchanted. */
  twist?: Record<TreeForm, FantasyTwistRecipe>;
}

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
  return isNeedleLike(type)
    ? { shape: 'mass', perDensity: 170, sizeScale: 1.15, material, masses: { masses: 12, massLayering: 1.8 } }
    : { shape: 'mass', perDensity: 150, sizeScale: 1.43, material };
};

// Low-poly and stylized are calibrated so a Species with density 0.5 and leaf-spray size 0.35 m comes
// out close to each Style's own broadleaf / conifer Definitions. Realistic draws far more (cheap, 2
// triangle) cards per twig than its own Definitions: a Species has fewer twigs than the realistic
// generic trees (the low-poly and stylized triangle budgets cap them at about 40-90), so the cards
// have to fill the crown. Deeper branch levels get little detail (twigs are thin and many).
const LOOKS = {
  'low-poly': {
    trunk: { sides: 5, sections: 4, flareSections: 2 },
    branches: [{ sides: 4, sections: 2 }, { sides: 3, sections: 1 }],
    bark: untexturedBark,
    fruitSides: 4,
    roots: { sides: 3, sections: 2 },
    strandSides: 3,
    leaf: (type) =>
      isNeedleLike(type)
        ? { shape: 'needle', perDensity: 14, sizeScale: 1.86, material: untexturedLeaf }
        : { shape: 'clump', perDensity: 4, sizeScale: 2.86, material: untexturedLeaf },
  },
  stylized: {
    trunk: { sides: 10, sections: 8, flareSections: 3 },
    branches: [{ sides: 6, sections: 3 }, { sides: 4, sections: 1 }, { sides: 3, sections: 1 }],
    bark: untexturedBark,
    fruitSides: 6,
    roots: { sides: 6, sections: 4 },
    strandSides: 4,
    // All puffs; smaller and denser for needle / scale foliage.
    leaf: (type) =>
      isNeedleLike(type)
        ? { shape: 'puff', perDensity: 8, sizeScale: 1.7, material: untexturedLeaf }
        : { shape: 'puff', perDensity: 4, sizeScale: 3.14, material: untexturedLeaf },
  },
  realistic: {
    trunk: { sides: 12, sections: 10, flareSections: 3 },
    branches: [{ sides: 8, sections: 6 }, { sides: 5, sections: 4 }, { sides: 3, sections: 2 }],
    // A texture per Bark Type and per Leaf Type (scripts/generate-textures.mjs).
    bark: (type) => ({ roughness: 0.95, ...BARK_TEXTURES[type] }),
    fruitSides: 9,
    roots: { sides: 8, sections: 6 },
    strandSides: 5,
    leaf: (type) =>
      isNeedleLike(type)
        ? { shape: 'card', perDensity: 120, sizeScale: 1.7, material: { roughness: 0.7, map: LEAF_TEXTURES[type], alphaTest: 0.4 } }
        : { shape: 'card', perDensity: 80, sizeScale: 2.2, material: { roughness: 0.65, map: LEAF_TEXTURES[type], alphaTest: 0.4 } },
  },
  painterly: {
    trunk: { sides: 10, sections: 6, flareSections: 3 },
    branches: [{ sides: 6, sections: 3 }, { sides: 4, sections: 1 }, { sides: 3, sections: 1 }],
    bark: paintedBark,
    fruitSides: 6,
    roots: { sides: 6, sections: 3 },
    strandSides: 4,
    leaf: paintedLeaf,
  },
  // Stylized's detail (one side fewer on the first branch level: a Corkscrew needs 6 Sections per Twists,
  // ADR 0016); fewer, bigger pom-pom puffs (about half the count at 1.6× the size), smaller and
  // denser for needle / scale foliage. Its Twist recipe and colours: ./whimsical/recipe.ts.
  whimsical: {
    trunk: { sides: 10, sections: 8, flareSections: 3 },
    branches: [{ sides: 5, sections: 3 }, { sides: 4, sections: 1 }, { sides: 3, sections: 1 }],
    bark: untexturedBark,
    fruitSides: 6,
    roots: { sides: 6, sections: 4 },
    strandSides: 4,
    fantasy: WHIMSICAL,
    leaf: (type) =>
      isNeedleLike(type)
        ? { shape: 'puff', perDensity: 6, sizeScale: 2, material: untexturedLeaf }
        : { shape: 'puff', perDensity: 2, sizeScale: 5, material: untexturedLeaf },
  },
  // Stylized's detail (one side fewer on the first branch level: its Snake adds 3 Sections per Twists,
  // ADR 0015); sparse glowing cards, far fewer than Realistic's so the sinuous branches show through, a
  // glowing texture per Leaf Type and one veined bark. Its Twist recipe, colours and Inner Glow: ./enchanted/recipe.ts.
  enchanted: {
    trunk: { sides: 10, sections: 8, flareSections: 3 },
    branches: [{ sides: 5, sections: 3 }, { sides: 4, sections: 1 }, { sides: 3, sections: 1 }],
    bark: () => ({ roughness: 0.85, map: VEINED_BARK, normalMap: null }),
    fruitSides: 6,
    roots: { sides: 6, sections: 4 },
    strandSides: 4,
    fantasy: ENCHANTED,
    leaf: (type) => {
      const material = { roughness: 0.8, map: GLOWING_LEAVES[type], alphaTest: 0.4 };
      return isNeedleLike(type)
        ? { shape: 'card', perDensity: 40, sizeScale: 1.9, material }
        : { shape: 'card', perDensity: 24, sizeScale: 2.4, material };
    },
  },
  // Painterly's look (painted shading, bark and Leaf Masses, the Species' own colours) on Enchanted's
  // shapes: Enchanted's Snake Twist recipe (./stylized-painterly/recipe.ts), one side fewer on the first
  // branch level like Enchanted (its Snake adds 3 Sections per Twists, ADR 0015). Keeps real sizes.
  'stylized-painterly': {
    trunk: { sides: 10, sections: 6, flareSections: 3 },
    branches: [{ sides: 5, sections: 3 }, { sides: 4, sections: 1 }, { sides: 3, sections: 1 }],
    bark: paintedBark,
    fruitSides: 6,
    roots: { sides: 6, sections: 3 },
    strandSides: 4,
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

/** `{ [key]: value }` for an optional block that is present, `{}` when it is absent (to spread). */
function present<K extends string, V>(key: K, value: V | undefined): { [P in K]?: V } {
  return value === undefined ? {} : ({ [key]: value } as { [P in K]?: V });
}

/** The Style-neutral content of a source: every non-look field, plus foliage and bark. */
interface Neutral {
  /** Definition fields that pass through (the Habit Block with its shape and Sculpts, Season, Wind, Flowers, Fruit, ...). */
  base: Record<string, unknown> & (
    | { habit: 'tree'; tree: { trunk: object; branches: object[]; roots?: object; sculpts: object[] } }
    | { habit: 'climber'; climber: object }
    | { habit: 'shrub'; shrub: { stems: object; branches: object[]; sculpts: object[] } }
  );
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

function fromSpecies(species: SpeciesDefinition): Neutral {
  const { id, name, scientificName, description, season, wind, variation, flowers, fruit, foliage, bark } = species;
  // The Habit Block: the Species' own shape, with no Sculpts yet.
  const block =
    species.habit === 'tree'
      ? { habit: species.habit, tree: { trunk: species.trunk, branches: species.branches, sculpts: [], ...present('roots', species.roots) } }
      : species.habit === 'climber'
        ? { habit: species.habit, climber: { ...species.climber, sculpts: [] } }
        : { habit: species.habit, shrub: { stems: species.stems, branches: species.branches, sculpts: [] } };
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
    features: {},
  };
}

function fromDefinition(input: PlantDefinition | PlantDefinitionInput): Neutral {
  const definition = parseDefinition(input);
  const { leaves, materials, ...base } = definition;
  // Definitions not made by `apply` carry no Leaf / Bark Type: guess them from how they are drawn.
  const leafType = leaves.type ?? (leaves.shape === 'needle' || /needle/.test(materials.leaf.map ?? '') ? 'needle' : 'broad');
  const source = LOOKS[styleOfShading(materials.shading)].leaf(leafType);
  return {
    base,
    foliage: {
      type: leafType,
      density: leaves.count / source.perDensity,
      size: leaves.size / (base.habit === 'climber' ? 1 : source.sizeScale),
      sizeVariation: leaves.sizeVariation,
      start: leaves.start,
      angle: leaves.angle,
    },
    bark: {
      type: materials.bark.type ?? 'furrowed',
      color: materials.bark.color,
      ...present('groundTint', materials.bark.groundTint),
    },
    features: materialFeaturesOf(definition),
    ...present('innerGlow', materials.innerGlow),
    ...present('leafStart', leaves.growthStart),
  };
}

function draw(name: StyleName, { base, foliage, bark, features, innerGlow, leafStart }: Neutral): PlantDefinition {
  const look: StyleLook = LOOKS[name];
  const leaf = look.leaf(foliage.type);
  const fruit = base.fruit as PlantDefinition['fruit'];
  const levelDetail = (i: number) => look.branches[Math.min(i, look.branches.length - 1)];
  // A Climber's leaves are counted per metre of Strand (`climber.leafSpacing`) and its foliage size is one real
  // leaf; each Style's own Climber leaf look comes with the per-Habit Style detail (ADR 0028).
  const climber = base.habit === 'climber';
  // A Shrub's thin Stems take the first branch level's detail, and each branch level the next one's (ADR 0028).
  const block =
    base.habit === 'tree'
      ? {
          tree: {
            ...base.tree,
            trunk: { ...base.tree.trunk, ...look.trunk },
            branches: base.tree.branches.map((level, i) => ({ ...level, ...levelDetail(i) })),
            ...present('roots', base.tree.roots && { ...base.tree.roots, ...look.roots }),
          },
        }
      : base.habit === 'climber'
        ? { climber: { ...base.climber, sides: look.strandSides } }
        : {
          shrub: {
            ...base.shrub,
            stems: { ...base.shrub.stems, ...levelDetail(0) },
            branches: base.shrub.branches.map((level, i) => ({ ...level, ...levelDetail(i + 1) })),
          },
        };
  return parseDefinition({
    ...base,
    ...present('fruit', fruit && { ...fruit, sides: look.fruitSides }),
    ...block,
    leaves: {
      type: foliage.type,
      count: Math.round(foliage.density * leaf.perDensity),
      shape: leaf.shape,
      size: foliage.size * (climber ? 1 : leaf.sizeScale),
      sizeVariation: foliage.sizeVariation,
      start: foliage.start,
      angle: foliage.angle,
      ...leaf.masses,
      ...present('growthStart', leafStart),
    },
    materials: {
      shading: styleShading(name),
      bark: { type: bark.type, color: bark.color, ...look.bark(bark.type), ...present('groundTint', bark.groundTint) },
      leaf: { ...leaf.material, ...present('crownNormals', features.crownNormals), ...present('translucency', features.translucency) },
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
  const neutral = species ? fromSpecies(species) : fromDefinition(source as PlantDefinition | PlantDefinitionInput);
  // A Climber has no Form: it is drawn as a broadleaf (its Twist comes with the per-Habit Style detail).
  const form = species?.habit === 'tree' ? species.form : formOfLeafType(neutral.foliage.type);
  let definition = draw(name, neutral);
  // A Fantasy Style writes its Twist and colours (ADR 0017), milder for conifers: a Species' Form, or a
  // Definition's from its Leaf Type. Other Styles keep the ones a Fantasy Style wrote: `draw` passes them through.
  const { fantasy, twist } = LOOKS[name] as StyleLook;
  if (fantasy) definition = parseDefinition(applyFantasy(fantasy, definition, form));
  // Stylized Painterly writes Enchanted's Twist only and keeps the source's colours and Season.
  if (twist) definition = parseDefinition(applyTwist(twist, definition, form));
  // Every Style draws at real size; a Target Height is opt-in and written into the lengths (ADR 0028).
  if (options?.targetHeight !== undefined) definition = applyTargetHeight(definition, options.targetHeight);
  return (overrides ? extendDefinition(definition, overrides) : definition) as StyledDefinition<S>;
}
