// SUGGESTED_MATERIAL_FEATURES and withMaterialFeatures (#57, ADR 0042): the values per Style that the Style
// sets by default, and how an app changes them or switches them off. Species never set a Material Feature.
import { describe, expect, it } from 'vitest';
import {
  extendDefinition,
  loadStyle,
  materialFeaturesOf,
  parseDefinition,
  STYLE_NAMES,
  SUGGESTED_MATERIAL_FEATURES,
  DefinitionError,
  withMaterialFeatures,
  type MaterialFeatures,
  type PlantDefinition,
  type StyleName,
} from '../src/index';
import * as allSpecies from '../src/species';
import { oak, type SpeciesDefinition } from '../src/species';
import lowPoly from '../src/styles/low-poly';
import painterly from '../src/styles/painterly';
import realistic from '../src/styles/realistic';
import stylized from '../src/styles/stylized';

const featuresOf = materialFeaturesOf;

/** The Definition without its Material Features, to compare everything else. */
const withoutFeatures = (definition: PlantDefinition): unknown => {
  const leaf = { ...definition.materials.leaf };
  delete leaf.crownNormals;
  delete leaf.boughShading;
  delete leaf.translucency;
  const materials = { ...definition.materials, leaf };
  delete materials.occlusion;
  return { ...definition, materials };
};

const deepFreeze = <T>(value: T): T => {
  if (typeof value === 'object' && value !== null) {
    for (const v of Object.values(value)) deepFreeze(v);
    Object.freeze(value);
  }
  return value;
};

const all: Required<MaterialFeatures> = {
  crownNormals: 0.4,
  boughShading: 0.5,
  translucency: { strength: 0.5, edge: 0.6, ambient: 0.3 },
  occlusion: { strength: 0.7 },
};

describe('SUGGESTED_MATERIAL_FEATURES', () => {
  it('has a suggestion for every built-in Style', () => {
    expect(Object.keys(SUGGESTED_MATERIAL_FEATURES).sort()).toEqual([...STYLE_NAMES].sort());
  });

  it.each(STYLE_NAMES)('the %s suggestion passes validation and turns features on', (style) => {
    const features = SUGGESTED_MATERIAL_FEATURES[style];
    const definition = withMaterialFeatures(stylized.broadleaf, features);
    expect(featuresOf(parseDefinition(definition))).toEqual(features);
    expect(features.crownNormals).toBeGreaterThan(0);
    expect(features.occlusion?.strength).toBeGreaterThan(0);
  });

  it('suggests translucency for the stylized and realistic Styles, not for low-poly', () => {
    expect(SUGGESTED_MATERIAL_FEATURES['low-poly'].translucency).toBeUndefined();
    expect(SUGGESTED_MATERIAL_FEATURES.stylized.translucency).toBeDefined();
    expect(SUGGESTED_MATERIAL_FEATURES.realistic.translucency).toBeDefined();
  });
});

describe('withMaterialFeatures', () => {

  it('returns a new Definition and leaves its input untouched', () => {
    const input = deepFreeze(structuredClone(realistic.broadleaf));
    const before = structuredClone(input);
    const result = withMaterialFeatures(input, all);
    expect(result).not.toBe(input);
    expect(input).toEqual(before);
  });

  it('does not keep references to the features object it is given', () => {
    const features = structuredClone(all);
    const result = withMaterialFeatures(lowPoly.broadleaf, features);
    features.translucency.strength = 1;
    features.occlusion.strength = 0;
    expect(result.materials.leaf.translucency).toEqual(all.translucency);
    expect(result.materials.occlusion).toEqual(all.occlusion);
  });

  it('sets exactly the given features and changes nothing else', () => {
    const base = lowPoly.apply(oak);
    for (const features of [all, { crownNormals: 1 }, { occlusion: { strength: 0.2 } }, { translucency: all.translucency }]) {
      const result = withMaterialFeatures(base, features);
      expect(featuresOf(result)).toEqual(features);
      expect(withoutFeatures(result)).toEqual(withoutFeatures(base));
    }
  });

  it('replaces the features already set: a feature left out is switched off, {} switches all off', () => {
    const opted = withMaterialFeatures(stylized.broadleaf, all);
    expect(featuresOf(withMaterialFeatures(opted, { crownNormals: 0.5 }))).toEqual({ crownNormals: 0.5 });
    const off = withMaterialFeatures(opted, {});
    expect(featuresOf(off)).toEqual({});
    expect(off).toEqual(withoutFeatures(stylized.broadleaf));
  });

  it('accepts a Definition input and returns a full, valid Definition', () => {
    const result = withMaterialFeatures({ schemaVersion: 4, habit: 'tree', tree: {} }, SUGGESTED_MATERIAL_FEATURES.stylized);
    expect(parseDefinition(result)).toEqual(result);
    expect(featuresOf(result)).toEqual(SUGGESTED_MATERIAL_FEATURES.stylized);
  });

  it('rejects out-of-range values like parseDefinition does', () => {
    expect(() => withMaterialFeatures(oakDefinition(), { crownNormals: 2 })).toThrow(DefinitionError);
    expect(() => withMaterialFeatures(oakDefinition(), { occlusion: { strength: -1 } })).toThrow('materials.occlusion.strength');
  });

  it('composes with extendDefinition', () => {
    const result = extendDefinition(withMaterialFeatures(oakDefinition(), all), { leaves: { size: 0.5 } });
    expect(featuresOf(result)).toEqual(all);
  });
});

function oakDefinition(): PlantDefinition {
  return realistic.apply(oak);
}

describe('materialFeaturesOf', () => {
  it('reads the Material Features a Definition has, in the shape withMaterialFeatures takes', () => {
    const definition = parseDefinition({
      schemaVersion: 4,
      habit: 'tree',
      tree: {},
      materials: { leaf: { crownNormals: 0.4, translucency: { strength: 0.5, edge: 0.6, ambient: 0.2 } }, occlusion: { strength: 0.7 } },
    });
    expect(materialFeaturesOf(definition)).toEqual({
      crownNormals: 0.4,
      translucency: { strength: 0.5, edge: 0.6, ambient: 0.2 },
      occlusion: { strength: 0.7 },
    });
  });

  it('leaves out the features that are off', () => {
    expect(materialFeaturesOf(withMaterialFeatures(stylized.broadleaf, {}))).toEqual({});
    const only = parseDefinition({ schemaVersion: 4, habit: 'tree', tree: {}, materials: { occlusion: { strength: 0.3 } } });
    expect(materialFeaturesOf(only)).toEqual({ occlusion: { strength: 0.3 } });
    expect(Object.keys(materialFeaturesOf(only))).toEqual(['occlusion']);
  });

  it('round-trips with withMaterialFeatures', () => {
    for (const style of STYLE_NAMES) {
      const features = SUGGESTED_MATERIAL_FEATURES[style];
      expect(materialFeaturesOf(withMaterialFeatures(stylized.broadleaf, features))).toEqual(features);
    }
  });
});

describe('built-in Styles and Species', () => {
  const species = Object.values(allSpecies).filter((v): v is SpeciesDefinition => typeof v === 'object' && v !== null && 'bark' in v);

  it("every built-in Style's own Definitions have its suggested Material Features", async () => {
    for (const name of STYLE_NAMES) {
      const style = await loadStyle(name);
      for (const form of ['broadleaf', 'conifer'] as const) {
        expect(featuresOf(style[form]), `${name} ${form}`).toEqual(SUGGESTED_MATERIAL_FEATURES[name]);
      }
    }
  });

  it('a re-styled Definition takes the new suggestion only while it still has the old one', () => {
    const fresh = stylized.apply(oak);
    expect(featuresOf(realistic.apply(fresh))).toEqual(SUGGESTED_MATERIAL_FEATURES.realistic);
    // Switched off, or tuned: the app's choice, kept in every Style.
    expect(featuresOf(realistic.apply(withMaterialFeatures(fresh, {})))).toEqual({});
    expect(featuresOf(realistic.apply(withMaterialFeatures(fresh, all)))).toEqual(all);
  });

  it("no built-in Species sets a Material Feature; it gets the Style's", () => {
    expect(species.length).toBeGreaterThan(0);
    for (const s of species) {
      expect(JSON.stringify(s), s.id).not.toMatch(/crownNormals|boughShading|translucency|occlusion/);
      for (const style of [lowPoly, stylized, realistic, painterly]) expect(featuresOf(style.apply(s)), `${style.name} ${s.id}`).toEqual(SUGGESTED_MATERIAL_FEATURES[style.name as StyleName]);
    }
  }, 30_000); // applies every Species in every Style (Painterly measures each tree: slow under load)
});
