import { describe, expect, expectTypeOf, it } from 'vitest';
import { Object3D } from 'three/webgpu';
import * as core from '../src/index';
import * as effects from '../src/effects';
import * as react from '../src/react';
import { createPlant, createTree, hashPlantData, Plant, type PlantDefinition, type PlantSkeleton, type TreeDefinition, type TreeSkeleton } from '../src/index';

const definition = { schemaVersion: 4, habit: 'tree', tree: {} } as const;

describe('createPlant', () => {
  it('grows a Plant: a three.js object marked isPlant', () => {
    const plant = createPlant(definition, { seed: 4 });
    expect(plant).toBeInstanceOf(Plant);
    expect(plant).toBeInstanceOf(Object3D);
    expect(plant.isPlant).toBe(true);
    expect(plant.name).toBe('Plant');
    expect(plant.seed).toBe(4);
  });

  it('is what createTree grows for a Tree Definition (createTree is a shortcut)', () => {
    const tree = createTree(definition, { seed: 4, growth: 0.5 });
    const plant = createPlant(definition, { seed: 4, growth: 0.5 });
    expect(tree).toBeInstanceOf(Plant);
    expect(hashPlantData(tree.data)).toBe(hashPlantData(plant.data));
    expect(tree.growth).toBe(plant.growth);
  });
});

describe('Habit-narrowed types', () => {
  it('narrow a Plant Definition and its skeleton on `habit` to the Tree shape', () => {
    const plant = createPlant(definition, { seed: 2 });
    const def: PlantDefinition = plant.definition;
    const skeleton: PlantSkeleton = plant.data.skeleton;
    expect([def.habit, skeleton.habit]).toEqual(['tree', 'tree']);
    if (def.habit === 'tree') expectTypeOf(def).toEqualTypeOf<TreeDefinition>();
    if (skeleton.habit === 'tree') expectTypeOf(skeleton).toEqualTypeOf<TreeSkeleton>();
    expectTypeOf<TreeDefinition['tree']['trunk']['length']>().toEqualTypeOf<number>();
  });
});

describe('the 1.0 plant names', () => {
  it('removes the old general tree names from every entry point, with no aliases', () => {
    const gone = {
      core: ['Tree', 'bakeTree', 'exportBakedTree', 'disposeBakedTree', 'hashTreeData', 'ForestTree', 'TreeDefinitionError'],
      effects: ['TREE_ID', 'TREE_MASK', 'TREE_NORMAL', 'treeHighlight', 'treeOutline', 'treeColorGrade', 'createTreeEffects', 'applyTreeEffects', 'TreeEffects', 'SUGGESTED_TREE_EFFECTS', 'treeIdOf', 'treeFromId', 'readTreeId', 'treeEffectsPass', 'createTreeMask'],
      react: ['TreeEffect', 'useTreeStyle', 'preloadTreeStyle'],
    };
    for (const name of gone.core) expect(core, name).not.toHaveProperty(name);
    for (const name of gone.effects) expect(effects, name).not.toHaveProperty(name);
    for (const name of gone.react) expect(react, name).not.toHaveProperty(name);
  });

  it('exports the plant names, keeping createTree and React <Tree> as shortcuts', () => {
    for (const name of ['createPlant', 'createTree', 'Plant', 'bakePlant', 'exportBakedPlant', 'disposeBakedPlant', 'hashPlantData', 'ForestPlant', 'DefinitionError']) {
      expect(core, name).toHaveProperty(name);
    }
    for (const name of ['PLANT_ID', 'PLANT_MASK', 'PLANT_NORMAL', 'plantHighlight', 'plantOutline', 'plantColorGrade', 'createPlantEffects', 'applyPlantEffects', 'PlantEffects', 'SUGGESTED_PLANT_EFFECTS', 'plantIdOf', 'plantFromId']) {
      expect(effects, name).toHaveProperty(name);
    }
    for (const name of ['Plant', 'Tree', 'PlantEffect', 'useStyle', 'preloadStyle']) expect(react, name).toHaveProperty(name);
  });

  it("names the MRT channels 'plantId' and 'plantMask'", () => {
    expect(effects.PLANT_ID).toBe('plantId');
    expect(effects.PLANT_MASK).toBe('plantMask');
  });

  it('tags each part material with userData.plantPart and its Habit', () => {
    const plant = createPlant(definition);
    expect([plant.wood, plant.leaves, plant.fruit].map((m) => (m.material as { userData: Record<string, unknown> }).userData)).toEqual([
      { plantPart: 'bark', plantHabit: 'tree' },
      { plantPart: 'leaves', plantHabit: 'tree' },
      { plantPart: 'fruit', plantHabit: 'tree' },
    ]);
  });
});
