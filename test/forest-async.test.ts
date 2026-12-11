// createForestAsync (ADR 0039): a Forest's Variants generated one at a time, in the Variant Worker or one per frame
// on the main thread, give the same Forest as createForest.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { InstancedMesh, InterleavedBufferAttribute, Mesh, type BufferAttribute, type BufferGeometry } from 'three/webgpu';
import { createForest, createForestAsync, DefinitionError, parseDefinition, type Forest, type ForestOptions, type ForestPlacement, type PlantDefinitionInput } from '../src/index';
import { buildForestAsync } from '../src/forest';
import { withLightLevel, type DressedClimber } from '../src/forest/dressing';
import { workerGenerator, type VariantWorker } from '../src/forest/variant-generator';
import { handleVariantMessage, type VariantMessage } from '../src/forest/variant-work';

const tree: PlantDefinitionInput = {
  schemaVersion: 4,
  habit: 'tree',
  tree: { trunk: { length: 5, lengthVariation: 0, bend: 0 }, branches: [{ count: 3 }, { count: 2 }] },
  leaves: { count: 2 },
};
const ivy: PlantDefinitionInput = { schemaVersion: 4, habit: 'climber', climber: { reach: [2, 3], leaders: 2 } };
const placements: ForestPlacement[] = Array.from({ length: 12 }, (_, i) => ({ id: i, position: [(i % 4) * 2, 0, Math.floor(i / 4) * 2], rotation: i }));
const lod = { light: 10, impostor: 40, impostorAtlas: { frames: 4, size: 256 } };
const dressedOptions: ForestOptions = { variants: 4, seed: 5, dress: { climber: ivy, share: 0.5 }, lod };

/** A WebGPURenderer as the Forest sees it (see forest-habits.test.ts). */
function fakeRenderer() {
  const target = { isWebGPURenderer: true, backend: { isWebGPUBackend: true }, info: { frame: 1 }, compute: vi.fn(), render: vi.fn(), setRenderTarget: vi.fn() };
  return new Proxy(target, {
    get: (t, key) => (key in t ? t[key as keyof typeof t] : typeof key === 'string' && /^(get|set)[A-Z]/.test(key) ? () => undefined : undefined),
  });
}

/** Draws every instanced mesh once on WebGPU, so a lod Forest makes its Detail Levels. */
async function drawn(forest: Forest): Promise<Forest> {
  const renderer = fakeRenderer();
  const meshes: InstancedMesh[] = [];
  forest.traverse((o) => {
    if (o instanceof InstancedMesh) meshes.push(o);
  });
  for (const mesh of meshes) (mesh.onBeforeRender as (...args: unknown[]) => void)(renderer, null, null, mesh.geometry, mesh.material, null);
  await forest.lodReady;
  return forest;
}

/** Every mesh's name and vertex data (instanced and Detail Level meshes), to compare two Forests by. */
function vertexData(forest: Forest) {
  const vertices = (geometry: BufferGeometry) => {
    const position = geometry.getAttribute('position') as BufferAttribute | InterleavedBufferAttribute | undefined;
    return { index: geometry.getIndex()?.array, vertices: position instanceof InterleavedBufferAttribute ? position.data.array : position?.array };
  };
  const out: unknown[] = [];
  forest.traverse((o) => {
    if (o instanceof Mesh) out.push({ name: o.name, ...vertices(o.geometry) });
  });
  return out;
}

/** A Worker stand-in running the Variant Worker's code in-process, replies cloned (as postMessage does) and async. */
function inProcessWorker() {
  const listeners = new Map<string, ((event: unknown) => void)[]>();
  const worker = {
    posted: 0,
    terminated: 0,
    postMessage(message: VariantMessage) {
      worker.posted++;
      const sent = structuredClone(message);
      setTimeout(() => {
        const { reply, transfer } = handleVariantMessage(sent);
        const received = structuredClone(reply, { transfer });
        for (const listener of listeners.get('message') ?? []) listener({ data: received });
      }, 0);
    },
    addEventListener(type: string, listener: (event: unknown) => void) {
      listeners.set(type, [...(listeners.get(type) ?? []), listener]);
    },
    terminate() {
      worker.terminated++;
    },
    emit(type: string, event: unknown) {
      for (const listener of listeners.get(type) ?? []) listener(event);
    },
  };
  return worker;
}

afterEach(() => vi.restoreAllMocks());

describe('createForestAsync', () => {
  it('gives the same Forest as createForest, on the main thread where there are no Workers', async () => {
    const forest = await createForestAsync(tree, placements, { variants: 3, seed: 2 });
    const expected = createForest(tree, placements, { variants: 3, seed: 2 });
    expect(forest.variants.map((v) => v.data)).toStrictEqual(expected.variants.map((v) => v.data));
    expect(forest.size).toBe(12);
    expect(vertexData(forest)).toStrictEqual(vertexData(expected));
  });

  it('gives the same Detail Levels and Dressed Variants as createForest', async () => {
    const forest = await drawn(await createForestAsync(tree, placements, { ...dressedOptions, worker: false }));
    const expected = await drawn(createForest(tree, placements, dressedOptions));
    expect(forest.variants.map((v) => v.climber !== null)).toEqual(expected.variants.map((v) => v.climber !== null));
    expect(forest.variants.map((v) => v.climber?.data ?? null)).toStrictEqual(expected.variants.map((v) => v.climber?.data ?? null));
    expect(vertexData(forest)).toStrictEqual(vertexData(expected));
  });

  it('gives the same Forest from the Variant Worker, one job per Variant, and ends the idle Worker', async () => {
    const worker = inProcessWorker();
    const generator = workerGenerator({ createWorker: () => worker as unknown as VariantWorker, idleMs: 0 });
    const forest = await drawn(await buildForestAsync(parseDefinition(tree), placements, dressedOptions, generator));
    expect(worker.posted).toBe(4);
    expect(vertexData(forest)).toStrictEqual(vertexData(await drawn(createForest(tree, placements, dressedOptions))));
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(worker.terminated).toBe(1);
  });

  it('falls back on the main thread when the Worker fails, with one warning', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const worker = inProcessWorker();
    worker.postMessage = () => {
      worker.posted++;
      setTimeout(() => worker.emit('error', new Error('could not load')), 0);
    };
    const generator = workerGenerator({ createWorker: () => worker as unknown as VariantWorker });
    const options = { variants: 3, seed: 2 };
    const forest = await buildForestAsync(parseDefinition(tree), placements, options, generator);
    expect(vertexData(forest)).toStrictEqual(vertexData(createForest(tree, placements, options)));
    expect(warn).toHaveBeenCalledTimes(1);
    expect(worker.terminated).toBe(1);
  });

  it('rejects with the signal reason once aborted, and makes no Forest', async () => {
    const controller = new AbortController();
    const building = createForestAsync(tree, placements, { variants: 4, signal: controller.signal, worker: false });
    controller.abort(new Error('moved away'));
    await expect(building).rejects.toThrow('moved away');
    await expect(createForestAsync(tree, placements, { signal: AbortSignal.abort(new Error('gone')) })).rejects.toThrow('gone');
  });

  it('rejects invalid input before generating anything', async () => {
    await expect(createForestAsync(ivy, placements)).rejects.toThrow(DefinitionError);
    await expect(createForestAsync(tree, placements, { variants: 0 })).rejects.toThrow(RangeError);
    await expect(createForestAsync(tree, placements, { lod: { light: 40, impostor: 10 } })).rejects.toThrow(RangeError);
  });

  it('generates one Variant per task on the main thread', async () => {
    let tasks = 0;
    const ticking = setInterval(() => tasks++, 0);
    const building = createForestAsync(tree, placements, { variants: 4, worker: false });
    await building;
    clearInterval(ticking);
    // Four Variants and the Forest itself, each after its own task: the interval ran in between.
    expect(tasks).toBeGreaterThanOrEqual(4);
  });

  it('makes a Dressed Climber\'s Light level ahead, so drawing Detail Levels only reads it', () => {
    const light = vi.fn((levels: number) => ({ levels }) as unknown as ReturnType<DressedClimber['light']>);
    const climber = withLightLevel({ full: {} as DressedClimber['full'], light }, 2);
    expect(light).toHaveBeenCalledTimes(1);
    expect(climber.light(2)).toBe(climber.light(2));
    expect(light).toHaveBeenCalledTimes(1);
    climber.light(1);
    expect(light).toHaveBeenCalledTimes(2);
  });
});
