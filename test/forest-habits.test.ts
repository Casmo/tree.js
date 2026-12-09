// Forests of every Habit (ADR 0032): Shrub Forests, and Forests dressed with a Climber.
import { describe, expect, it, vi } from 'vitest';
import { InstancedMesh, Mesh } from 'three/webgpu';
import { createForest, DefinitionError, DetailLevel, type Forest, type ForestOptions, type ForestPlacement, type PlantDefinitionInput } from '../src/index';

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

export { type ForestOptions };
