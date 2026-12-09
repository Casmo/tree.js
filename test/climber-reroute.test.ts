import { describe, expect, it } from 'vitest';
import {
  BatchedMesh,
  Bone,
  BoxGeometry,
  Float32BufferAttribute,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  Scene,
  Skeleton,
  SkinnedMesh,
  Uint16BufferAttribute,
  WebGPURenderer,
  WGSLNodeBuilder,
  type Object3D,
} from 'three/webgpu';
import { createPlant, createTree, hashPlantData, type ClimberDefinitionInput, type CreatePlantOptions, type Host, type Plant } from '../src/index';

/** A small tree.js Tree to climb, and the same Definition regrown. */
const oak = () => ({ schemaVersion: 4, habit: 'tree', tree: { trunk: { length: 4, radius: 0.3 } } }) as const;

const ivy: ClimberDefinitionInput = { schemaVersion: 4, habit: 'climber', climber: {} };

function box(width: number, height: number, depth: number, x: number, y: number, z: number): Mesh {
  const mesh = new Mesh(new BoxGeometry(width, height, depth), new MeshBasicMaterial());
  mesh.position.set(x, y, z);
  return mesh;
}
/** A 4 m wide wall, 3 m high, whose front face is 12.5 cm behind the Rooting Point. */
const wall = () => box(4, 3.5, 0.5, 0, 1.25, -0.375);

/** A renderer as onBeforeRender sees it (the Host Watch only needs the call). */
const renderer = { isWebGPURenderer: true, info: { render: { frame: 0 } } };
/** One frame: the scene's matrices are updated and the Climber drawn, so its Host Watch looks. */
function frame(plant: Plant): void {
  let root: Object3D = plant;
  while (root.parent) root = root.parent;
  root.updateMatrixWorld();
  for (const mesh of [plant.wood, plant.leaves]) (mesh.onBeforeRender as (...args: unknown[]) => void)(renderer, null, null, mesh.geometry, mesh.material, null);
}

/** A fresh Climber on the same Host, as createPlant routes it now. */
const fresh = (host: Host, options: CreatePlantOptions = {}) => hashPlantData(createPlant(ivy, { transition: 0, ...options, host }).data);
const hash = (plant: Plant) => hashPlantData(plant.data);

/** A scene with a wall and a Climber in front of it. */
function scene(options: CreatePlantOptions = {}, extra: Object3D[] = []) {
  const world = new Scene();
  const w = wall();
  world.add(w, ...extra);
  const host: Host = { objects: [w, ...extra] };
  const plant = createPlant(ivy, { seed: 2, transition: 0, ...options, host });
  world.add(plant);
  return { world, wall: w, host, plant };
}

describe('Re-route on a Host change (ADR 0030)', () => {
  it('follows a Host that moves: settled equals a fresh createPlant', async () => {
    const { wall: w, host, plant } = scene();
    const before = hash(plant);
    frame(plant);
    expect(plant.rerouting).toBe(false);
    w.position.x += 0.6;
    frame(plant);
    expect(plant.rerouting).toBe(true);
    await plant.settled;
    expect(plant.rerouting).toBe(false);
    expect(hash(plant)).not.toBe(before);
    expect(hash(plant)).toBe(fresh(host, { seed: 2 }));
  });

  it('follows a geometry change and an explicit hostChanged', async () => {
    const { wall: w, host, plant } = scene();
    frame(plant);
    w.geometry = new BoxGeometry(1.2, 3.5, 0.5);
    frame(plant);
    await plant.settled;
    expect(hash(plant)).toBe(fresh(host, { seed: 2 }));

    // Vertices edited in place, without a version bump: only hostChanged(object) can tell.
    const positions = w.geometry.getAttribute('position');
    for (let i = 0; i < positions.count; i++) positions.setX(i, positions.getX(i) * 3);
    frame(plant);
    expect(plant.rerouting).toBe(false);
    plant.hostChanged(w);
    expect(plant.rerouting).toBe(true);
    await plant.settled;
    expect(hash(plant)).toBe(fresh(host, { seed: 2 }));
  });

  it('sees objects added to the Host through hostChanged(), and a new Host through setHost', async () => {
    const { host, plant, world } = scene();
    const ledge = box(1.5, 0.1, 0.4, 0.3, 1.2, 0);
    world.add(ledge);
    (host.objects as Object3D[]).push(ledge);
    plant.hostChanged();
    await plant.settled;
    expect(hash(plant)).toBe(fresh(host, { seed: 2 }));

    const other: Host = { objects: [box(3, 3, 0.3, 0, 1.5, 0.4)] };
    plant.setHost(other);
    await plant.settled;
    expect(hash(plant)).toBe(fresh(other, { seed: 2 }));
  });

  it('follows Clear Zones that come, move and go', async () => {
    const zone = box(0.8, 0.8, 0.8, 0.2, 1.2, 0);
    zone.visible = false;
    const { world, host, plant } = scene();
    world.add(zone);
    const zoned: Host = { ...host, clear: [zone] };
    plant.setHost(zoned);
    await plant.settled;
    expect(hash(plant)).toBe(fresh(zoned, { seed: 2 }));
    zone.position.set(-0.4, 0.6, 0);
    frame(plant);
    await plant.settled;
    expect(hash(plant)).toBe(fresh(zoned, { seed: 2 }));
  });

  it('follows an Attachment Point that moves with its object', async () => {
    const bracket = new Group();
    bracket.position.set(0.8, 1.6, -0.125);
    const { world, host, plant } = scene();
    world.add(bracket);
    const pointed: Host = { ...host, points: [{ name: 'nail', position: [0, 0, 0], object: bracket }] };
    plant.setHost(pointed);
    await plant.settled;
    const before = hash(plant);
    bracket.position.set(-0.6, 2, -0.125);
    frame(plant);
    expect(plant.rerouting).toBe(true);
    await plant.settled;
    expect(hash(plant)).not.toBe(before);
    expect(hash(plant)).toBe(fresh(pointed, { seed: 2 }));
  });

  it('coalesces overlapping changes into one follow-up and settles on the last Host state', async () => {
    const { wall: w, host, plant } = scene();
    frame(plant);
    let rerouted = 0;
    plant.addEventListener('rerouted', () => rerouted++);
    for (let i = 0; i < 6; i++) {
      w.position.x += 0.1;
      w.position.z -= 0.02;
      frame(plant);
      await Promise.resolve();
    }
    await plant.settled;
    expect(rerouted).toBeGreaterThan(0);
    expect(rerouted).toBeLessThan(6);
    expect(hash(plant)).toBe(fresh(host, { seed: 2 }));
  });

  it('treats a moved Climber as a Host change, and a Climber moved with its Host as none', async () => {
    const holder = new Group();
    const { world, wall: w, plant } = scene();
    world.add(holder);
    holder.add(w, plant);
    frame(plant);
    holder.position.set(5, 0, 2);
    holder.rotation.y = 0.5;
    frame(plant);
    expect(plant.rerouting).toBe(false);

    plant.position.x = 0.5;
    frame(plant);
    await plant.settled;
    // A fresh Climber at the same place relative to the wall.
    const moved = wall();
    moved.position.x -= 0.5;
    expect(hash(plant)).toBe(fresh({ objects: [moved] }, { seed: 2 }));
  });

  it('follows a regrown host Tree, and never re-routes on the Tree Growth', async () => {
    const tree = createTree(oak(), { seed: 1 });
    tree.position.set(0, 0, -0.4);
    const world = new Scene();
    world.add(tree);
    const host: Host = { objects: [tree] };
    const plant = createPlant(ivy, { seed: 3, transition: 0, host });
    world.add(plant);
    frame(plant);
    tree.growth = 0.3;
    frame(plant);
    expect(plant.rerouting).toBe(false);

    // The Tree moves against the Climber: a plain Host change.
    tree.position.x += 0.2;
    frame(plant);
    await plant.settled;
    expect(hash(plant)).toBe(hashPlantData(createPlant(ivy, { seed: 3, host }).data));

    // Regrown with another Seed, then another Definition: the Tree signals it itself (no hostChanged).
    tree.regrow({ seed: 7 });
    expect(tree.seed).toBe(7);
    expect(hashPlantData(tree.data)).toBe(hashPlantData(createTree(oak(), { seed: 7 }).data));
    frame(plant);
    expect(plant.rerouting).toBe(true);
    await plant.settled;
    expect(hash(plant)).toBe(hashPlantData(createPlant(ivy, { seed: 3, host }).data));

    const taller = { schemaVersion: 4, habit: 'tree', tree: { trunk: { length: 6, radius: 0.35 } } } as const;
    tree.regrow({ definition: taller });
    expect(tree.definition.tree.trunk.length).toBe(6);
    expect(tree.growth).toBe(0.3);
    frame(plant);
    await plant.settled;
    expect(hash(plant)).toBe(hashPlantData(createPlant(ivy, { seed: 3, host }).data));
    expect(plant.hostTree).toBe(tree);
  });

  it('regrows a Tree in place, keeping its Growth, Season, Wind and riders; refuses another Habit', () => {
    const tree = createTree(oak(), { seed: 1, growth: 0.5, season: 0.4 });
    const growth = tree.growthUniform;
    tree.regrow({ seed: 4 });
    expect(tree.version).toBe(1);
    expect(tree.growthUniform).toBe(growth);
    expect(tree.growth).toBe(0.5);
    expect(tree.season).toBe(0.4);
    expect(() => tree.regrow({ definition: ivy as never })).toThrow(/Habit/);
    expect(() => createPlant(ivy).regrow({ seed: 2 })).toThrow(TypeError);
  });

  it('rides another Tree, a Tree where it rode none and none where it rode one, through setHost', async () => {
    const world = new Scene();
    const first = createTree(oak(), { seed: 1 });
    first.position.set(0, 0, -0.4);
    const second = createTree(oak(), { seed: 5 });
    second.position.set(0.2, 0, -0.5);
    const w = wall();
    world.add(first, second, w);
    const plant = createPlant(ivy, { seed: 3, transition: 0, host: { objects: [first] } });
    world.add(plant);
    frame(plant);
    expect(plant.hostTree).toBe(first);

    const onSecond: Host = { objects: [second] };
    plant.setHost(onSecond);
    await plant.settled;
    expect(plant.hostTree).toBe(second);
    expect(first.riders).not.toContain(plant);
    expect(second.riders).toContain(plant);
    expect(hash(plant)).toBe(hashPlantData(createPlant(ivy, { seed: 3, host: onSecond }).data));
    // The Climber now grows with the second Tree.
    second.growth = 0.2;
    expect(plant.effectiveGrowth).toBe(0.2);

    const onWall: Host = { objects: [w] };
    plant.setHost(onWall);
    await plant.settled;
    expect(plant.hostTree).toBe(null);
    expect(second.riders).not.toContain(plant);
    expect(plant.effectiveGrowth).toBe(1);
    expect(hash(plant)).toBe(fresh(onWall, { seed: 3 }));

    const wallPlant = createPlant(ivy, { seed: 3, transition: 0, host: onWall });
    world.add(wallPlant);
    wallPlant.setHost({ objects: [first] });
    await wallPlant.settled;
    expect(wallPlant.hostTree).toBe(first);
    expect(hash(wallPlant)).toBe(hashPlantData(createPlant(ivy, { seed: 3, host: { objects: [first] } }).data));
  });

  it('follows a SkinnedMesh Host into a new pose', async () => {
    const geometry = new BoxGeometry(4, 3.5, 0.5, 2, 4, 1);
    const count = geometry.getAttribute('position').count;
    geometry.setAttribute('skinIndex', new Uint16BufferAttribute(new Array(count * 4).fill(0), 4));
    geometry.setAttribute('skinWeight', new Float32BufferAttribute(Array.from({ length: count }, () => [1, 0, 0, 0]).flat(), 4));
    const skinned = new SkinnedMesh(geometry, new MeshBasicMaterial());
    skinned.position.set(0, 1.25, -0.375);
    const bone = new Bone();
    skinned.add(bone);
    const world = new Scene();
    world.add(skinned);
    world.updateMatrixWorld();
    skinned.bind(new Skeleton([bone]));
    const host: Host = { objects: [skinned] };
    const plant = createPlant(ivy, { seed: 2, transition: 0, host });
    world.add(plant);
    frame(plant);
    expect(plant.rerouting).toBe(false);
    // The pose changes, the mesh does not move.
    bone.position.x = 0.7;
    frame(plant);
    expect(plant.rerouting).toBe(true);
    await plant.settled;
    expect(hash(plant)).toBe(fresh(host, { seed: 2 }));
    // A Climber moved with its posed Host sees nothing.
    const holder = new Group();
    world.add(holder);
    holder.add(skinned, plant);
    holder.position.set(3, 0, 1);
    frame(plant);
    expect(plant.rerouting).toBe(false);
  });

  it('follows a BatchedMesh Host whose instances move', async () => {
    const batched = new BatchedMesh(2, 400, 800, new MeshBasicMaterial());
    const slab = batched.addGeometry(new BoxGeometry(4, 3.5, 0.5));
    const instance = batched.addInstance(slab);
    batched.setMatrixAt(instance, new Matrix4().makeTranslation(0, 1.25, -0.375));
    const world = new Scene();
    world.add(batched);
    const host: Host = { objects: [batched] };
    const plant = createPlant(ivy, { seed: 2, transition: 0, host });
    world.add(plant);
    frame(plant);
    expect(plant.rerouting).toBe(false);
    batched.setMatrixAt(instance, new Matrix4().makeTranslation(0.8, 1.25, -0.375));
    frame(plant);
    expect(plant.rerouting).toBe(true);
    await plant.settled;
    expect(hash(plant)).toBe(fresh(host, { seed: 2 }));
  });

  it('watches its Host every frame even when none of its meshes is drawn', async () => {
    const { world, wall: w, plant } = scene();
    world.updateMatrixWorld();
    w.position.x += 0.6;
    plant.wood.visible = plant.leaves.visible = false;
    world.updateMatrixWorld();
    expect(plant.rerouting).toBe(true);
    await plant.settled;
  });

  it('replays only the touched Strands for a change away from the plant, and reports it', async () => {
    const far = box(1, 1, 1, 30, 0.5, 0);
    const { plant } = scene({}, [far]);
    frame(plant);
    const events: string[][] = [];
    plant.addEventListener('rerouted', (event) => events.push(event.replayed));
    const before = hash(plant);
    far.position.x += 1;
    frame(plant);
    await plant.settled;
    expect(events).toEqual([[]]);
    expect(hash(plant)).toBe(before);
  });

  it('turns the watch off with watchHost: false', async () => {
    const { wall: w, host, plant } = scene({ watchHost: false });
    w.position.x += 0.6;
    frame(plant);
    expect(plant.rerouting).toBe(false);
    plant.hostChanged(w);
    await plant.settled;
    expect(hash(plant)).toBe(fresh(host, { seed: 2 }));
  });

  it('shows the old routing until the new one is ready, then swaps at once with transition 0', async () => {
    const { wall: w, plant } = scene();
    frame(plant);
    const geometry = plant.wood.geometry;
    w.position.x += 0.6;
    frame(plant);
    expect(plant.wood.geometry).toBe(geometry);
    await plant.settled;
    expect(plant.wood.geometry).not.toBe(geometry);
    expect(plant.wood.geometry.getAttribute('aReroute')).toBeUndefined();
    expect(plant.wood.geometry.getAttribute('position').count).toBe(plant.data.wood.positions.length / 3);
  });

  it('plays a transition: kept parts stay, cut parts shrink back and new parts grow out', async () => {
    const { wall: w, plant } = scene({ transition: 0.2 });
    frame(plant);
    w.position.x += 0.3;
    frame(plant);
    const done = plant.settled;
    let settled = false;
    void done.then(() => (settled = true));
    // Wait for the result: the outgoing parts take the Plant's meshes and the incoming ones join them.
    await new Promise<void>((resolve) => plant.addEventListener('rerouted', () => resolve()));
    expect(plant.wood.geometry.getAttribute('aReroute')).toBeDefined();
    expect(plant.children.some((child) => child.name === 'wood (incoming)')).toBe(true);
    expect(settled).toBe(false);
    // The Growth reveal plays it: both the outgoing and the incoming parts read their transition window.
    const incoming = plant.children.find((child) => child.name === 'leaves (incoming)') as Mesh;
    expect(vertexShader(plant.wood)).toContain('aReroute');
    expect(vertexShader(incoming)).toContain('aReroute');
    await done;
    expect(plant.children.some((child) => child.name === 'wood (incoming)')).toBe(false);
    expect(plant.wood.geometry.getAttribute('aReroute')).toBeUndefined();
    expect(vertexShader(plant.wood)).not.toContain('aReroute');
  });

  it('settles now: a playing transition ends at once, and a Re-route still to come swaps in without one', async () => {
    const { wall: w, host, plant } = scene({ transition: 60 });
    frame(plant);
    w.position.x += 0.3;
    frame(plant);
    await new Promise<void>((resolve) => plant.addEventListener('rerouted', () => resolve()));
    expect(plant.children.some((child) => child.name === 'wood (incoming)')).toBe(true);
    plant.settleNow();
    expect(plant.children.some((child) => child.name === 'wood (incoming)')).toBe(false);
    await plant.settled;
    expect(hash(plant)).toBe(fresh(host, { seed: 2 }));
    // Asked before the Re-route is in: it swaps in at once, no transition.
    w.position.x += 0.3;
    frame(plant);
    expect(plant.rerouting).toBe(true);
    plant.settleNow();
    await plant.settled;
    expect(plant.children.some((child) => child.name === 'wood (incoming)')).toBe(false);
    expect(hash(plant)).toBe(fresh(host, { seed: 2 }));
    // The next Host change plays its transition again.
    w.position.x -= 0.3;
    frame(plant);
    await new Promise<void>((resolve) => plant.addEventListener('rerouted', () => resolve()));
    expect(plant.children.some((child) => child.name === 'wood (incoming)')).toBe(true);
    plant.settleNow();
  });

  it('has nothing to re-route on other Habits', async () => {
    const tree = createTree(oak(), { seed: 1 });
    expect(tree.rerouting).toBe(false);
    await tree.settled;
    tree.hostChanged();
    tree.settleNow();
    expect(() => tree.setHost({ objects: [] })).toThrow(TypeError);
  });
});

/** The vertex shader (WGSL) three builds for `mesh`, without a GPU (as in climber.test.ts). */
function vertexShader(mesh: Mesh): string {
  const canvas = { style: {}, width: 1, height: 1, addEventListener() {}, removeEventListener() {}, getContext: () => null };
  const renderer = new WebGPURenderer({ canvas: canvas as unknown as HTMLCanvasElement });
  (renderer as unknown as { _bindings?: unknown })._bindings = undefined;
  (renderer.backend as unknown as { device: unknown }).device = { limits: { maxUniformBufferBindingSize: 65536 } };
  renderer.hasFeature = () => false;
  const builder = new (WGSLNodeBuilder as unknown as new (object: Mesh, renderer: WebGPURenderer) => { scene: Scene; camera: PerspectiveCamera; build(): void; vertexShader: string })(mesh, renderer);
  builder.scene = new Scene();
  builder.camera = new PerspectiveCamera();
  builder.build();
  return builder.vertexShader;
}
