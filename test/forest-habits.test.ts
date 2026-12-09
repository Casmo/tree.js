// Forests of every Habit (ADR 0032): Shrub Forests, and Forests dressed with a Climber.
import { describe, expect, it, vi } from 'vitest';
import { InstancedMesh, Mesh, type MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import { createForest, createPlant, DefinitionError, DetailLevel, hashPlantData, type Forest, type ForestOptions, type ForestPlacement, type PlantDefinitionInput, type PlantShaderHook } from '../src/index';

/** A small rose-like Shrub: a clump of thin arching Stems carrying two branch levels. */
const shrub: PlantDefinitionInput = {
  schemaVersion: 4,
  habit: 'shrub',
  shrub: {
    stems: { count: [6, 8], length: 1.2, clumpRadius: 0.2, fan: 40, arch: 0.3 },
    branches: [{ count: 4 }, { count: 3, start: 0.2 }],
  },
  leaves: { count: 4 },
};

const placements: ForestPlacement[] = Array.from({ length: 12 }, (_, i) => ({ id: i, position: [(i % 4) * 2, 0, Math.floor(i / 4) * 2], rotation: i }));

/** Whether a promise has settled after the current tasks ran. */
async function settled(promise: Promise<unknown>): Promise<boolean> {
  let done = false;
  promise.then(() => (done = true)).catch(() => {});
  await new Promise((resolve) => setTimeout(resolve, 0));
  return done;
}

/** A WebGPURenderer as the Forest sees it (see forest-lod.test.ts). */
function fakeRenderer(frame = 1) {
  const target = {
    isWebGPURenderer: true,
    backend: { isWebGPUBackend: true },
    info: { frame },
    compute: vi.fn(),
    render: vi.fn(),
    setRenderTarget: vi.fn(),
  };
  return new Proxy(target, {
    get: (t, key) => (key in t ? t[key as keyof typeof t] : typeof key === 'string' && /^(get|set)[A-Z]/.test(key) ? () => undefined : undefined),
  });
}

function instanced(forest: Forest): InstancedMesh[] {
  const out: InstancedMesh[] = [];
  forest.traverse((o) => {
    if (o instanceof InstancedMesh) out.push(o);
  });
  return out;
}

/** The meshes a Forest draws its Detail Levels with (plain meshes, drawn indirectly). */
function levelMeshes(forest: Forest): Mesh[] {
  return forest.children.filter((o): o is Mesh => o instanceof Mesh && !(o instanceof InstancedMesh));
}

const triangles = (meshes: Mesh[]) => meshes.reduce((sum, m) => sum + m.geometry.getIndex()!.count / 3, 0);

/** Draws every instanced mesh once on WebGPU, then waits for the Detail Levels and the bake. */
async function drawn(forest: Forest, renderer = fakeRenderer()) {
  for (const mesh of instanced(forest)) (mesh.onBeforeRender as (...args: unknown[]) => void)(renderer, null, null, mesh.geometry, mesh.material, null);
  expect(await settled(forest.lodReady)).toBe(true);
  return renderer;
}

describe('a Shrub Forest', () => {
  it('draws many Shrubs of one Shrub Definition from its Variants', () => {
    const forest = createForest(shrub, placements, { variants: 3, seed: 2 });
    expect(forest.definition.habit).toBe('shrub');
    expect(forest.size).toBe(12);
    for (const variant of forest.variants) {
      expect(variant.data.skeleton.habit).toBe('shrub');
      expect(variant.wood.count).toBe(variant.plants.length);
    }
  });

  it('has a Light level (fewer faces, same Stems) and an Impostor, as a Tree Forest', async () => {
    const forest = createForest(shrub, placements, { variants: 2, seed: 2, lod: { light: 5, impostor: 20, impostorAtlas: { frames: 4, size: 256 } } });
    const renderer = await drawn(forest);
    for (const variant of forest.variants) {
      const of = (level: string) => levelMeshes(forest).filter((m) => m.name.split(' ')[2] === String(variant.index) && m.name.endsWith(` ${level}`));
      expect(of('full').map((m) => m.name.split(' ')[1])).toEqual(['wood', 'leaves']);
      expect(of('light').map((m) => m.name.split(' ')[1])).toEqual(['wood', 'leaves']);
      expect(triangles(of('light'))).toBeLessThan(triangles(of('full')));
      expect(levelMeshes(forest).filter((m) => m.name === `forest impostor ${variant.index}`)).toHaveLength(1);
    }
    expect(renderer.render).toHaveBeenCalledTimes(4); // tree and wood layer per Variant
    expect(forest.lodUniforms!.farthest.value).toBe(DetailLevel.Impostor);
  });
});

describe('Forest Habits', () => {
  it('refuses a Climber Definition: Climbers only join a Forest by dressing its Variants', () => {
    const ivy: PlantDefinitionInput = { schemaVersion: 4, habit: 'climber', climber: {} };
    expect(() => createForest(ivy, placements)).toThrow(DefinitionError);
  });
});


/** A small tree with a straight 5 m trunk. */
const tree: PlantDefinitionInput = {
  schemaVersion: 4,
  habit: 'tree',
  tree: { trunk: { length: 5, lengthVariation: 0, bend: 0 }, branches: [{ count: 3 }, { count: 2 }] },
  leaves: { count: 2 },
};
/** An evergreen clinger with a short Reach. */
const ivy: PlantDefinitionInput = { schemaVersion: 4, habit: 'climber', climber: { reach: [2, 3], leaders: 2 } };

const dressed = (options: Partial<ForestOptions> = {}) => createForest(tree, placements, { variants: 4, seed: 5, dress: { climber: ivy, share: 0.5 }, ...options });

describe('Dressed Variants', () => {
  it('dress a share of the Variants with the Climber, the same ones for the same forest seed', () => {
    const forest = dressed();
    const picks = forest.variants.map((v) => v.climber !== null);
    expect(picks.filter(Boolean)).toHaveLength(2);
    expect(dressed().variants.map((v) => v.climber !== null)).toEqual(picks);
    expect(createForest(tree, placements, { variants: 4, seed: 5, dress: { climber: ivy, share: 1 } }).variants.every((v) => v.climber)).toBe(true);
    expect(createForest(tree, placements, { variants: 4, seed: 5, dress: { climber: ivy, share: 0 } }).variants.every((v) => !v.climber)).toBe(true);
    expect(createForest(tree, placements, { variants: 4, seed: 5 }).variants.every((v) => !v.climber)).toBe(true);
  });

  it('route the Climber once on its Variant, riding it as a Climber riding that tree would', () => {
    const forest = dressed();
    for (const variant of forest.variants.filter((v) => v.climber)) {
      const climber = variant.climber!;
      expect(climber.definition.habit).toBe('climber');
      expect(climber.data.skeleton.habit).toBe('climber');
      // Every clinging part rides the tree (ADR 0025).
      expect(climber.data.wood.attributes.aHostGrowth).toBeDefined();
      expect(climber.data.leaves.attributes.aHostGrowth).toBeDefined();
      // Rooted and routed as a Climber created over a Plant of the Variant's Seed (the Variant's base is its origin).
      const alone = createPlant(ivy, { seed: climber.seed, host: { objects: [createPlant(tree, { seed: variant.seed })] } }).data.skeleton;
      expect(climber.data.skeleton.rootingPoint).toEqual(alone.rootingPoint);
      expect(climber.data.skeleton.strands.map((s) => s.id)).toEqual(alone.strands.map((s) => s.id));
    }
    // Routed once per Variant, the same for the same forest seed.
    expect(dressed().variants.map((v) => v.climber && hashPlantData(v.climber.data))).toEqual(forest.variants.map((v) => v.climber && hashPlantData(v.climber.data)));
  });

  it('draw the Climber instanced with its Variant: one mesh per Climber part, sharing the instance data', () => {
    const forest = dressed();
    const variant = forest.variants.find((v) => v.climber)!;
    const climber = variant.climber!;
    expect(climber.meshes.map((m) => m.name)).toEqual([`forest strands ${variant.index}`, `forest climber leaves ${variant.index}`]);
    for (const mesh of climber.meshes) {
      expect(mesh.instanceMatrix).toBe(variant.wood.instanceMatrix);
      expect(mesh.count).toBe(variant.plants.length);
      expect(mesh.parent).toBe(forest);
      expect(variant.meshes).toContain(mesh);
    }
    // Raycasting a Climber mesh finds its tree (riders share their Host's Plant ID).
    expect(forest.plantAt({ object: climber.meshes[0], instanceId: 0 })).toBe(variant.plants[0]);
  });

  it('refuse a dressing that is not a Climber, and a share outside 0..1', () => {
    expect(() => createForest(tree, placements, { dress: { climber: shrub } })).toThrow(DefinitionError);
    expect(() => createForest(tree, placements, { dress: { climber: ivy, share: 1.5 } })).toThrow(RangeError);
  });

  it('dress a Shrub Forest too: the Climber rides the Stems', () => {
    const forest = createForest(shrub, placements, { variants: 2, seed: 1, dress: { climber: ivy, share: 1 } });
    for (const variant of forest.variants) expect(variant.climber!.data.wood.indices.length).toBeGreaterThan(0);
  });
});

/** The values of every uniform in a node graph. */
function uniformValues(root: Node): unknown[] {
  const values: unknown[] = [];
  root.traverse((node) => {
    const n = node as unknown as { isUniformNode?: boolean; value?: unknown };
    if (n.isUniformNode) values.push(n.value);
  });
  return values;
}

describe('Climber Growth', () => {
  it('is one Forest-wide value the Climbers grow at, times each Plant\'s Growth: a uniform, no recompile', () => {
    const hook = vi.fn<PlantShaderHook>(({ color }) => color);
    const forest = dressed({ climberGrowth: 0.25, shaderHooks: { bark: hook } });
    expect(forest.climberGrowth).toBe(0.25);
    // The Forest's hooks shade the Climber too, told apart by `habit`, with the Growth it is drawn at.
    const inputs = hook.mock.calls.map(([input]) => input);
    const climbers = inputs.filter((input) => input.habit === 'climber');
    expect(climbers).toHaveLength(2); // the two Dressed Variants
    expect(inputs.filter((input) => input.habit === 'tree')).toHaveLength(4);
    for (const input of climbers) expect(uniformValues(input.growth)).toContain(0.25);
    for (const input of inputs.filter((i) => i.habit === 'tree')) expect(uniformValues(input.growth)).not.toContain(0.25);

    const materials = forest.variants.flatMap((v) => v.climber?.meshes ?? []).map((m) => m.material as MeshStandardNodeMaterial);
    const versions = materials.map((m) => m.version);
    forest.climberGrowth = 0.6;
    for (const input of climbers) expect(uniformValues(input.growth)).toContain(0.6);
    expect(materials.map((m) => m.version)).toEqual(versions);
    forest.climberGrowth = 3;
    expect(forest.climberGrowth).toBe(1);
    expect(dressed().climberGrowth).toBe(1);
  });
});

describe('Dressed Variants at the Light level', () => {
  const lod = { light: 10, impostor: 40, impostorAtlas: { frames: 4, size: 256 } };
  const climberMeshes = (forest: Forest, index: number, level: string) =>
    levelMeshes(forest).filter((m) => (m.name.startsWith('forest strands') || m.name.startsWith('forest climber')) && m.name.endsWith(` ${index} ${level}`));

  it('draw the Climber at Full and Light with the Climber materials, thinned at Light', async () => {
    const forest = dressed({ lod });
    await drawn(forest);
    for (const variant of forest.variants) {
      const full = climberMeshes(forest, variant.index, 'full');
      const light = climberMeshes(forest, variant.index, 'light');
      if (!variant.climber) {
        expect([...full, ...light]).toEqual([]);
        continue;
      }
      expect(full.map((m) => m.name)).toEqual([`forest strands ${variant.index} full`, `forest climber leaves ${variant.index} full`]);
      expect(light.map((m) => m.name)).toEqual([`forest strands ${variant.index} light`, `forest climber leaves ${variant.index} light`]);
      expect(full.map((m) => m.material)).toEqual(variant.climber.meshes.map((m) => m.material));
      expect(light.map((m) => m.material)).toEqual(variant.climber.meshes.map((m) => m.material));
      // Same routing (one vertex layout per Strand segment), fewer sides, at most about half the leaves.
      expect(triangles(light.slice(0, 1))).toBeLessThan(triangles(full.slice(0, 1)) * 0.7);
      expect(triangles(light.slice(1))).toBeLessThan(triangles(full.slice(1)) * 0.55);
      for (const mesh of [...full, ...light]) expect(mesh.geometry.indirect).not.toBeNull();
    }
  });

  it('leave out the Climber parts clinging to the branch level the Light tree drops', async () => {
    // A long-reaching ivy (out onto the first branch level), on a Light tree that drops every branch level and on one that keeps them all.
    const dress = { climber: { ...ivy, climber: { reach: [8, 9], leaders: 3 } }, share: 1 };
    const thinned = dressed({ lod: { ...lod, lightDefinition: { tree: { branches: [] } } }, dress });
    const kept = dressed({ lod: { ...lod, lightDefinition: { tree: { branches: [{ count: 3 }, { count: 2 }] } } }, dress });
    await drawn(thinned);
    await drawn(kept);
    const index = thinned.variants.find((v) => v.climber)!.index;
    expect(triangles(climberMeshes(thinned, index, 'light'))).toBeLessThan(triangles(climberMeshes(kept, index, 'light')));
    // Full is not touched.
    expect(triangles(climberMeshes(thinned, index, 'full'))).toBe(triangles(climberMeshes(kept, index, 'full')));
  });
});
