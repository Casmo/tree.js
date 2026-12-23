// Suggested Material Features per Style, which the Style sets by default, and the helper that changes them (ADR 0042).
// Species never set Material Features.
import { parseDefinition } from '../definition/parse';
import type { MaterialFeatures, MaterialsDefinition, PlantDefinition, PlantDefinitionInput } from '../definition/types';
import type { StyleName } from './names';

/**
 * Suggested Material Features for each built-in Style. A Style sets them on every Species it draws and on its own
 * `broadleaf` and `conifer`; pass other features (or `{}` for none) to {@link withMaterialFeatures} to change that.
 *
 * Bough Shading is for the Styles that draw loose leaves, clumps or puffs in the Species' own colours; the painted
 * Styles paint their Leaf Masses already, and the Fantasy Styles keep their even candy colours and glow.
 *
 * Tuned against the e2e screenshots (e2e/material-features.spec.ts). Structural Occlusion only darkens
 * ambient light, so it is set high; translucency stays low enough that a crown against the sun keeps its shape.
 */
export const SUGGESTED_MATERIAL_FEATURES: Record<StyleName, MaterialFeatures> = {
  // Facets stay visible (half-way crown normals); no translucency, which would soften the flat look.
  'low-poly': {
    crownNormals: 0.5,
    boughShading: 0.8,
    occlusion: { strength: 0.8 },
  },
  // The crown lit as one soft shape, with a glow mostly at its thin edge against the sun.
  stylized: {
    crownNormals: 1,
    boughShading: 0.7,
    translucency: { strength: 0.3, edge: 0.8, ambient: 0.2 },
    occlusion: { strength: 0.9 },
  },
  // Some per-card detail stays; a natural glow, strongest at the thin edge of the crown.
  realistic: {
    crownNormals: 0.6,
    boughShading: 0.8,
    translucency: { strength: 0.45, edge: 0.7, ambient: 0.25 },
    occlusion: { strength: 0.9 },
  },
  // Painterly bends its cards to their Leaf Mass and paints its own depth (ADR 0014): a little of the whole
  // crown's shape on top, light occlusion (the painted gradient already darkens the inside), and a soft
  // glow at the thin edges against the sun.
  painterly: {
    crownNormals: 0.3,
    translucency: { strength: 0.3, edge: 0.8, ambient: 0.15 },
    occlusion: { strength: 0.35 },
  },
  // Each pom-pom lit as one smooth ball, so the toon bands run round the whole puff; occlusion keeps the
  // inner puffs a little darker. No translucency: the rim light does the edges.
  whimsical: {
    crownNormals: 1,
    occlusion: { strength: 0.7 },
  },
  // Painterly's paint on Enchanted's shapes: Painterly's features.
  'stylized-painterly': {
    crownNormals: 0.3,
    translucency: { strength: 0.3, edge: 0.8, ambient: 0.15 },
    occlusion: { strength: 0.35 },
  },
  // Leaves lit from behind (a moon, a lantern) glow at the thin edge of the crown on top of their Inner
  // Glow; some of the crown's shape and occlusion so the dark inside stays dark.
  enchanted: {
    crownNormals: 0.4,
    translucency: { strength: 0.6, edge: 0.8, ambient: 0.2 },
    occlusion: { strength: 0.8 },
  },
};

/**
 * The Material Features a Tree Definition has (`materials.leaf.crownNormals`, `materials.leaf.boughShading`, `materials.leaf.translucency`,
 * `materials.occlusion`), in the shape {@link withMaterialFeatures} takes. A feature that is absent is left
 * out; the values are the Definition's own (not copies).
 */
export function materialFeaturesOf(definition: PlantDefinition): MaterialFeatures {
  const { crownNormals, boughShading, translucency } = definition.materials.leaf;
  const { occlusion } = definition.materials;
  return {
    ...(crownNormals === undefined ? {} : { crownNormals }),
    ...(boughShading === undefined ? {} : { boughShading }),
    ...(translucency === undefined ? {} : { translucency }),
    ...(occlusion === undefined ? {} : { occlusion }),
  };
}

/** A Style's materials with these Material Features set (none may be set yet). */
function featuredMaterials(materials: MaterialsDefinition, { crownNormals, boughShading, translucency, occlusion }: MaterialFeatures): MaterialsDefinition {
  return {
    ...materials,
    leaf: {
      ...materials.leaf,
      ...(crownNormals === undefined ? {} : { crownNormals }),
      ...(boughShading === undefined ? {} : { boughShading }),
      ...(translucency === undefined ? {} : { translucency: { ...translucency } }),
    },
    ...(occlusion === undefined ? {} : { occlusion: { ...occlusion } }),
  };
}

/** A Style's own Definition with the Style's suggested Material Features. */
export function withSuggestedFeatures<D extends { materials: MaterialsDefinition }>(style: StyleName, definition: D): D {
  return { ...definition, materials: featuredMaterials(definition.materials, SUGGESTED_MATERIAL_FEATURES[style]) };
}

/**
 * Returns a new Tree Definition whose Material Features are exactly `features`: each feature given is
 * set, each feature left out is switched off (`{}` switches them all off). Everything else is kept. The
 * input is not changed. Throws a DefinitionError for an out-of-range value.
 *
 * ```ts
 * const plain = createTree(withMaterialFeatures(stylized.apply(oak), {})); // no Material Features at all
 * ```
 */
export function withMaterialFeatures(definition: PlantDefinition | PlantDefinitionInput, features: MaterialFeatures): PlantDefinition {
  const parsed = parseDefinition(definition);
  // parseDefinition returns fresh objects, so the copies can drop the old features.
  const leaf = { ...parsed.materials.leaf };
  delete leaf.crownNormals;
  delete leaf.boughShading;
  delete leaf.translucency;
  const materials = { ...parsed.materials };
  delete materials.occlusion;
  return parseDefinition({ ...parsed, materials: featuredMaterials({ ...materials, leaf }, features) });
}
