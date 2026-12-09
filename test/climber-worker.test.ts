import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BatchedMesh,
  BoxGeometry,
  BufferGeometry,
  InstancedMesh,
  InterleavedBuffer,
  InterleavedBufferAttribute,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Scene,
  type Object3D,
} from 'three/webgpu';
import { createPlant, createPlantAsync, createTree, hashPlantData, type ClimberDefinitionInput, type CreatePlantOptions, type Host, type Plant } from '../src/index';
import { buildClimber } from '../src/generator';
import { parseDefinition, type ClimberDefinition } from '../src/definition';
import { hostContext } from '../src/host';
import { HostSnapshots } from '../src/host/snapshot';
import { ReceivedHost } from '../src/host/received';
import { RerouteWorkspace, type RerouteMessage, type RerouteReply } from '../src/plant/reroute-work';

const ivy: ClimberDefinitionInput = { schemaVersion: 4, habit: 'climber', climber: {} };

function box(width: number, height: number, depth: number, x: number, y: number, z: number): Mesh {
  const mesh = new Mesh(new BoxGeometry(width, height, depth), new MeshBasicMaterial());
  mesh.position.set(x, y, z);
  return mesh;
}
const wall = () => box(4, 3.5, 0.5, 0, 1.25, -0.375);

const renderer = { isWebGPURenderer: true, info: { render: { frame: 0 } } };
/** One frame: the scene's matrices are updated and the Climber drawn, so its Host Watch looks. */
function frame(plant: Plant): void {
  let root: Object3D = plant;
  while (root.parent) root = root.parent;
  root.updateMatrixWorld();
  for (const mesh of [plant.wood, plant.leaves]) (mesh.onBeforeRender as (...args: unknown[]) => void)(renderer, null, null, mesh.geometry, mesh.material, null);
}
const hash = (plant: Plant) => hashPlantData(plant.data);
const fresh = (host: Host, options: CreatePlantOptions = {}) => hashPlantData(createPlant(ivy, { transition: 0, worker: false, ...options, host }).data);

/**
 * A Worker in the test's own thread: every message and reply goes through structuredClone (transferring what
 * the real one transfers), and the Worker's code runs on the next task, as a real Worker answers.
 */
class FakeWorker {
  static made: FakeWorker[] = [];
  /** What the Worker was sent, as it got it. */
  readonly messages: RerouteMessage[] = [];
  private readonly workspace = new RerouteWorkspace();
  private readonly listeners = new Map<string, ((event: unknown) => void)[]>();
  terminated = false;

  constructor(
    readonly url: URL,
    readonly options: WorkerOptions,
  ) {
    FakeWorker.made.push(this);
  }

  addEventListener(type: string, listener: (event: unknown) => void): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }

  postMessage(message: RerouteMessage, transfer: Transferable[]): void {
    const received = structuredClone(message, { transfer });
    this.messages.push(received);
    setTimeout(() => {
      if (this.terminated) return;
      const { reply, transfer: back } = this.workspace.handle(received);
      this.emit('message', { data: structuredClone(reply, { transfer: back }) as RerouteReply });
    }, 0);
  }

  emit(type: string, event: unknown): void {
    for (const listener of this.listeners.get(type) ?? []) listener(event);
  }

  terminate(): void {
    this.terminated = true;
  }
}

/** A Worker that fails to load (a bundler that could not bundle it): an error event, no answers. */
class BrokenWorker extends FakeWorker {
  override postMessage(): void {
    setTimeout(() => this.emit('error', new Event('error')), 0);
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  FakeWorker.made = [];
});

function scene(options: CreatePlantOptions = {}) {
  const world = new Scene();
  const w = wall();
  world.add(w);
  const host: Host = { objects: [w] };
  const plant = createPlant(ivy, { seed: 2, transition: 0, ...options, host });
  world.add(plant);
  frame(plant);
  return { world, wall: w, host, plant };
}

describe('Re-routes in a Web Worker (ADR 0030)', () => {
  it('runs time-sliced on the main thread, with no error, where there are no Workers (Node)', async () => {
    expect(typeof (globalThis as { Worker?: unknown }).Worker).toBe('undefined');
    const warn = vi.spyOn(console, 'warn');
    const error = vi.spyOn(console, 'error');
    const { wall: w, host, plant } = scene();
    w.position.x += 0.6;
    frame(plant);
    await plant.settled;
    expect(hash(plant)).toBe(fresh(host, { seed: 2 }));
    expect(warn).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
  });

  it('runs in a Worker by default where there are Workers, and `worker: false` keeps it on the main thread', async () => {
    vi.stubGlobal('Worker', FakeWorker);
    const { wall: w, plant } = scene();
    expect(FakeWorker.made).toHaveLength(0); // made on the first Re-route, not at createPlant
    w.position.x += 0.6;
    frame(plant);
    await plant.settled;
    expect(FakeWorker.made).toHaveLength(1);
    expect(FakeWorker.made[0]!.options.type).toBe('module');
    expect(FakeWorker.made[0]!.messages).toHaveLength(1);

    const off = scene({ worker: false });
    off.wall.position.x += 0.6;
    frame(off.plant);
    await off.plant.settled;
    expect(FakeWorker.made).toHaveLength(1);

    plant.dispose();
    expect(FakeWorker.made[0]!.terminated).toBe(true);
  });

  it('gives the same Climber as the main thread: identical hashes on both paths', async () => {
    vi.stubGlobal('Worker', FakeWorker);
    const inWorker = scene();
    const onMain = scene({ worker: false });
    const move = (w: Mesh, x: number) => {
      w.position.x += x;
      w.rotation.y += x / 4;
    };
    for (const x of [0.6, -0.25]) {
      move(inWorker.wall, x);
      move(onMain.wall, x);
      frame(inWorker.plant);
      frame(onMain.plant);
      await Promise.all([inWorker.plant.settled, onMain.plant.settled]);
      expect(hash(inWorker.plant)).toBe(hash(onMain.plant));
      expect(hash(inWorker.plant)).toBe(fresh(inWorker.host, { seed: 2 }));
    }
    // The second Re-route replayed the routing the Worker made, by id.
    expect(FakeWorker.made[0]!.messages.map((m) => typeof m.replay?.routing)).toEqual(['object', 'number']);
    // The Host's own buffers were copied, never transferred away.
    expect(inWorker.wall.geometry.getAttribute('position').array.length).toBeGreaterThan(0);
  });

  it('gives the same Climber on a ridden Host Tree, with Detail Levels', async () => {
    vi.stubGlobal('Worker', FakeWorker);
    const oak = { schemaVersion: 4, habit: 'tree', tree: { trunk: { length: 4, radius: 0.3 } } } as const;
    const tree = createTree(oak, { seed: 1 });
    tree.position.set(0, 0, -0.4);
    const world = new Scene();
    world.add(tree);
    const host: Host = { objects: [tree] };
    const plant = createPlant(ivy, { seed: 3, transition: 0, host, lod: true });
    world.add(plant);
    frame(plant);
    tree.position.x += 0.2;
    frame(plant);
    await plant.settled;
    expect(FakeWorker.made[0]!.messages[0]!.light).toBe(true);
    expect(FakeWorker.made[0]!.messages[0]!.host.geometries[0]!.rides).toBeDefined();
    expect(hash(plant)).toBe(hashPlantData(createPlant(ivy, { seed: 3, host, worker: false }).data));
  });

  it('sends Host geometry again only when its vertices change', async () => {
    vi.stubGlobal('Worker', FakeWorker);
    const { wall: w, host, plant } = scene();
    const sent = () => FakeWorker.made[0]!.messages.map((m) => m.host.geometries.length);

    w.position.x += 0.6;
    frame(plant);
    await plant.settled;
    w.position.x -= 0.3; // moved: matrices only
    frame(plant);
    await plant.settled;
    expect(sent()).toEqual([1, 0]);

    const positions = w.geometry.getAttribute('position');
    for (let i = 0; i < positions.count; i++) positions.setY(i, positions.getY(i) * 0.8);
    positions.needsUpdate = true; // vertices changed: sent again
    frame(plant);
    await plant.settled;
    expect(sent()).toEqual([1, 0, 1]);
    expect(hash(plant)).toBe(fresh(host, { seed: 2 }));

    for (let i = 0; i < positions.count; i++) positions.setX(i, positions.getX(i) * 0.7);
    plant.hostChanged(w); // edited in place, reported
    await plant.settled;
    expect(sent()).toEqual([1, 0, 1, 1]);
    expect(hash(plant)).toBe(fresh(host, { seed: 2 }));

    w.geometry = new BoxGeometry(2, 3.5, 0.5); // a new geometry
    frame(plant);
    await plant.settled;
    expect(sent()).toEqual([1, 0, 1, 1, 1]);
    expect(hash(plant)).toBe(fresh(host, { seed: 2 }));
  });

  it('falls back on the main thread when the Worker fails to load, with one warning', async () => {
    vi.stubGlobal('Worker', BrokenWorker);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { wall: w, host, plant } = scene();
    w.position.x += 0.6;
    frame(plant);
    await plant.settled;
    expect(hash(plant)).toBe(fresh(host, { seed: 2 }));
    w.position.x -= 0.2;
    frame(plant);
    await plant.settled;
    expect(hash(plant)).toBe(fresh(host, { seed: 2 }));
    expect(warn).toHaveBeenCalledTimes(1);
    expect(FakeWorker.made).toHaveLength(1);
  });
});

describe('createPlantAsync: a fresh Climber routed in the Worker (ADR 0038)', () => {
  it('gives the same Climber as createPlant, routed in a Worker, which then serves its Re-routes', async () => {
    vi.stubGlobal('Worker', FakeWorker);
    const w = wall();
    const host: Host = { objects: [w] };
    const plant = await createPlantAsync(ivy, { seed: 2, transition: 0, host });
    expect(FakeWorker.made).toHaveLength(1);
    expect(FakeWorker.made[0]!.messages[0]!.replay).toBeUndefined();
    expect(hash(plant)).toBe(fresh(host, { seed: 2 }));
    const world = new Scene();
    world.add(w, plant);
    frame(plant);
    w.position.x += 0.6;
    frame(plant);
    await plant.settled;
    expect(FakeWorker.made).toHaveLength(1);
    expect(hash(plant)).toBe(fresh(host, { seed: 2 }));
  });

  it('gives the same Climber on the main thread where there are no Workers, and any other Habit at once', async () => {
    const host: Host = { objects: [wall()] };
    expect(hash(await createPlantAsync(ivy, { seed: 5, host, reach: 2, mode: 'trail' }))).toBe(fresh(host, { seed: 5, reach: 2, mode: 'trail' }));
    const oak = { schemaVersion: 4, habit: 'tree', tree: {} } as const;
    expect(hashPlantData((await createPlantAsync(oak, { seed: 3 })).data)).toBe(hashPlantData(createTree(oak, { seed: 3 }).data));
  });

  it('rejects once its signal aborts, and refuses an invalid Definition or option at once', async () => {
    const controller = new AbortController();
    const pending = createPlantAsync(ivy, { seed: 1, host: { objects: [wall()] }, signal: controller.signal });
    controller.abort();
    await expect(pending).rejects.toBeDefined();
    await expect(createPlantAsync(ivy, { reach: -1 })).rejects.toThrow(RangeError);
  });
});

describe('HostSnapshots: a Host as the Worker gets it', () => {
  const definition = parseDefinition(ivy) as ClimberDefinition;

  it('answers every query as the main thread does: instanced, batched and interleaved meshes', () => {
    const world = new Scene();
    const posts = new InstancedMesh(new BoxGeometry(0.1, 2, 0.1), new MeshBasicMaterial(), 3);
    for (let i = 0; i < 3; i++) posts.setMatrixAt(i, new Matrix4().makeTranslation(-1 + i, 1, -0.2));
    const batched = new BatchedMesh(2, 200, 400, new MeshBasicMaterial());
    const rail = batched.addGeometry(new BoxGeometry(2.5, 0.08, 0.08));
    batched.setMatrixAt(batched.addInstance(rail), new Matrix4().makeTranslation(0, 1.5, -0.2));
    const source = new BoxGeometry(1, 1, 0.3).toNonIndexed();
    const flat = source.getAttribute('position');
    const interleaved = new InterleavedBuffer(new Float32Array(flat.count * 4), 4);
    for (let i = 0; i < flat.count; i++) interleaved.array.set([flat.getX(i), flat.getY(i), flat.getZ(i), 7], i * 4);
    const block = new Mesh(new BufferGeometry().setAttribute('position', new InterleavedBufferAttribute(interleaved, 3, 0)), new MeshBasicMaterial());
    block.position.set(0.6, 0.5, -0.5);
    world.add(posts, batched, block);
    world.updateMatrixWorld();
    const host: Host = { objects: [posts, batched, block] };
    const climber = new Mesh();
    climber.position.set(0.1, 0, 0.2);
    world.add(climber);

    const { snapshot, transfer } = new HostSnapshots().snapshot(host, climber);
    expect(snapshot.surfaces).toHaveLength(5); // 3 posts, 1 rail, 1 block
    expect(snapshot.geometries).toHaveLength(3);
    const received = new ReceivedHost().context(structuredClone(snapshot, { transfer }));
    const main = hostContext(host, climber);
    for (const seed of [1, 4]) {
      const a = buildClimber({ definition, seed, context: main });
      const b = buildClimber({ definition, seed, context: received });
      expect(hashPlantData(b.levels.full.data), `seed ${seed}`).toBe(hashPlantData(a.levels.full.data));
    }
  });
});
