import { describe, expect, it } from 'vitest';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { createForest, createTree, type ForestPlacement, type PlantDefinitionInput } from '../../src/index';
import { mrt, output, pass } from 'three/tsl';
import { NearestFilter, PerspectiveCamera, RedIntegerFormat, Scene, UnsignedIntType } from 'three/webgpu';
import { PLANT_ID, PLANT_MASK, plantEffectsPass, plantFromId, plantIdMRT, plantIdOf, plantIdTexture, plantMaskMRT } from '../../src/effects';

// A small tree keeps generation fast.
const definition: PlantDefinitionInput = { schemaVersion: 4, habit: 'tree', tree: { branches: [{ count: 3 }] }, leaves: { count: 2 } };

function grid(n: number): ForestPlacement[] {
  return Array.from({ length: n }, (_, i) => ({ position: [(i % 10) * 3, 0, Math.floor(i / 10) * 3] as [number, number, number] }));
}

describe('Tree ID', () => {
  it('gives a Tree a nonzero ID that resolves back to it', () => {
    const tree = createTree(definition, { seed: 1 });
    const id = plantIdOf(tree);
    expect(id).toBeGreaterThan(0);
    expect(plantIdOf(tree)).toBe(id);
    expect(plantFromId(id!)).toBe(tree);
  });

  it('gives every Tree and every Forest tree its own ID, resolving back to that tree', () => {
    const trees = [createTree(definition, { seed: 1 }), createTree(definition, { seed: 2 })];
    const forest = createForest(definition, grid(30), { variants: 3 });
    const all = [...trees, ...forest.plants];
    const ids = all.map((t) => plantIdOf(t)!);
    expect(new Set(ids).size).toBe(all.length);
    for (const [i, tree] of all.entries()) {
      expect(ids[i]).toBeGreaterThan(0);
      expect(plantFromId(ids[i]!)).toBe(tree);
    }
  });

  it('resolves every remaining tree after a swap-remove, and a removed tree to undefined', () => {
    const forest = createForest(definition, grid(12), { variants: 1 });
    const [first, second] = forest.plants;
    const firstId = plantIdOf(first!)!;
    forest.removePlant(first!);
    expect(plantIdOf(first!)).toBeUndefined();
    // The last tree took the removed tree's slot, and with it its ID.
    expect(plantFromId(firstId)).toBe(forest.plants.at(-1));
    for (const tree of forest.plants) expect(plantFromId(plantIdOf(tree)!)).toBe(tree);
    expect(plantFromId(plantIdOf(second!)!)).toBe(second);
    // The ID of the slot that is now empty resolves to nothing.
    expect(plantFromId(firstId + forest.size)).toBeUndefined();
  });

  it('resolves every tree after a Variant grows past its capacity', () => {
    const forest = createForest(definition, grid(4), { variants: 1 });
    const variant = forest.variants[0]!;
    const oldIds = forest.plants.map((t) => plantIdOf(t)!);
    const capacity = variant.capacity;
    for (let i = 0; i < capacity; i++) forest.addPlant({ id: `extra-${i}`, position: [i, 0, 50] });
    expect(variant.capacity).toBeGreaterThan(capacity);
    const ids = forest.plants.map((t) => plantIdOf(t)!);
    expect(new Set(ids).size).toBe(forest.size);
    for (const [i, tree] of forest.plants.entries()) expect(plantFromId(ids[i]!)).toBe(tree);
    // The old block belongs to meshes that are no longer drawn.
    for (const id of oldIds) expect(ids).not.toContain(id);
    for (const id of oldIds) expect(plantFromId(id)).toBeUndefined();
  });

  it('resolves 0 (not a tree), unknown IDs and trees of a disposed Forest to undefined', () => {
    expect(plantFromId(0)).toBeUndefined();
    expect(plantFromId(-1)).toBeUndefined();
    expect(plantFromId(1.5)).toBeUndefined();
    expect(plantFromId(0xffffffff)).toBeUndefined();
    const forest = createForest(definition, grid(3), { variants: 1 });
    const tree = forest.plants[0]!;
    const id = plantIdOf(tree)!;
    forest.dispose();
    expect(plantFromId(id)).toBeUndefined();
    expect(plantIdOf(tree)).toBeUndefined();
  });

  it('does not keep disposed trees alive', async () => {
    setFlagsFromString('--expose-gc');
    const gc = runInNewContext('gc') as () => void;
    const collected: string[] = [];
    const watcher = new FinalizationRegistry<string>((name) => collected.push(name));
    (() => {
      const tree = createTree(definition, { seed: 3 });
      const forest = createForest(definition, grid(3), { variants: 1 });
      plantIdOf(tree);
      plantIdOf(forest.plants[0]!);
      watcher.register(tree, 'tree');
      watcher.register(forest, 'forest');
      tree.dispose();
      forest.dispose();
    })();
    for (let i = 0; i < 20 && collected.length < 2; i++) {
      gc();
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    expect(collected.sort()).toEqual(['forest', 'tree']);
  });

  it('is an opt-in MRT target of one 32-bit unsigned integer per pixel', () => {
    expect(PLANT_ID).toBe('plantId');
    expect(Object.keys(plantIdMRT().outputNodes)).toEqual([PLANT_ID]);
    const scenePass = pass(new Scene(), new PerspectiveCamera());
    scenePass.setMRT(mrt({ output }).merge(plantMaskMRT()).merge(plantIdMRT()));
    const texture = plantIdTexture(scenePass);
    expect(texture).toBe(scenePass.getTexture(PLANT_ID));
    expect(texture).toMatchObject({ format: RedIntegerFormat, type: UnsignedIntType, magFilter: NearestFilter, minFilter: NearestFilter });
    // The tree mask's own pass is unchanged: no ID target unless asked for.
    expect(Object.keys(plantEffectsPass(new Scene(), new PerspectiveCamera()).pass.getMRT()!.outputNodes)).toEqual(['output', PLANT_MASK]);
  });
});
