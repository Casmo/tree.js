import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { Box3, BoxGeometry, BufferAttribute, Mesh, MeshBasicMaterial, Vector3, type Object3D } from 'three/webgpu';
import { bakePlant, createPlant, createTree, exportBakedPlant, type ClimberDefinitionInput } from '../src/index';
import { installGltfExporterGlobals } from './fixtures/node-gltf';
import { loadSpecies } from '../src/species';
import lowPoly from '../src/styles/low-poly';

/**
 * One `bakePlant` for every Habit (ADR 0033): mesh names, `plantPart`, riding Climbers in a baked Tree,
 * the root metadata and the opt-in Wind and Growth attributes.
 */

const ivy: ClimberDefinitionInput = {
  schemaVersion: 4,
  habit: 'climber',
  name: 'Test Ivy',
  climber: { adultFrom: 0.5 },
  flowers: { type: 'umbel', count: 4, size: 0.04, sizeVariation: 0.1, floweringGrowth: 0.7 },
  fruit: { type: 'berry', count: 3, size: 0.01, sizeVariation: 0.1, hang: 0.3 },
};

/** A 4 m wide wall, 3 m high, whose front face is 12.5 cm behind the Rooting Point. */
function wall(): Mesh {
  const mesh = new Mesh(new BoxGeometry(4, 3.5, 0.5), new MeshBasicMaterial());
  mesh.position.set(0, 1.25, -0.375);
  return mesh;
}

/** A Tree with a short trunk whose surface is about 0.15 m behind the origin, so ivy rooted there Rides it. */
function hostTree() {
  const tree = createTree({ schemaVersion: 4, habit: 'tree', tree: { trunk: { length: 1.5, radius: 0.3 } } });
  tree.position.set(0, 0, -0.45);
  return tree;
}

const meshesOf = (group: Object3D) => group.children.filter((c): c is Mesh => c instanceof Mesh);
const parts = (group: Object3D) => Object.fromEntries(meshesOf(group).map((m) => [m.name, m.userData.plantPart as string]));

describe('bakePlant: every Habit', () => {
  it('names the meshes of a Tree wood, leaves, fruit and flowers, each with its plantPart', () => {
    const tree = createTree(lowPoly.apply({ ...lowPoly.broadleaf, fruit: { type: 'round', count: 2, size: 0.2 }, flowers: { type: 'cup', count: 2 } }), { seed: 2, season: 0.1 });
    expect(parts(bakePlant(tree, { season: 0.05 }))).toMatchObject({ wood: 'wood', leaves: 'leaves', flowers: 'flowers' });
    expect(parts(bakePlant(tree, { season: 0.6 }))).toMatchObject({ wood: 'wood', fruit: 'fruit' });
  });

  it('bakes a Shrub like a Tree: its Stems are in wood', async () => {
    const shrub = createPlant(lowPoly.apply(await loadSpecies('hydrangea')), { seed: 1, season: 0.4 });
    expect(parts(bakePlant(shrub))).toEqual({ wood: 'wood', leaves: 'leaves', flowers: 'flowers' });
  });

  it('names the meshes of a Climber strands, climberLeaves, climberFruit and climberFlowers, and leaves out empty ones', () => {
    const plant = createPlant(ivy, { seed: 11, host: { objects: [wall()] } });
    expect(parts(bakePlant(plant, { season: 0.5 }))).toEqual({ strands: 'wood', climberLeaves: 'leaves', climberFruit: 'fruit', climberFlowers: 'flowers' });
    // A young Climber has not flowered or fruited yet: those meshes are left out.
    expect(parts(bakePlant(plant, { season: 0.5, growth: 0.3 }))).toEqual({ strands: 'wood', climberLeaves: 'leaves' });
  });
});

describe('bakePlant: the root', () => {
  const version = (JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string }).version;

  it('is named after the Definition (fallback Plant) and says what was baked', async () => {
    const oak = lowPoly.apply(await loadSpecies('oak'));
    const tree = createTree(oak, { seed: 7, growth: 0.6, season: 0.3 });
    const baked = bakePlant(tree);
    expect(baked.name).toBe(oak.name);
    expect(baked.userData).toEqual({
      treejs: version,
      schemaVersion: 4,
      habit: 'tree',
      species: 'oak',
      seed: 7,
      growth: 0.6,
      season: 0.3,
      host: 'none',
      hostGrowth: null,
      windAttributes: false,
      growthAttributes: false,
    });
    const unnamed = bakePlant(createTree({ schemaVersion: 4, habit: 'tree', tree: {} }));
    expect(unnamed.name).toBe('Plant');
    expect(unnamed.userData).toMatchObject({ species: null });
  });

  it("says a Climber's Host: none, objects or points, and tree with the Host Tree's Growth when it Rides one", () => {
    const host = (plant: ReturnType<typeof createPlant>) => bakePlant(plant).userData as { host: string; hostGrowth: number | null; habit: string };
    expect(host(createPlant(ivy, { seed: 1 }))).toMatchObject({ habit: 'climber', host: 'none', hostGrowth: null });
    expect(host(createPlant(ivy, { seed: 1, host: { objects: [wall()] } }))).toMatchObject({ host: 'objects', hostGrowth: null });
    expect(host(createPlant(ivy, { seed: 1, host: { points: [{ name: 'nail', position: new Vector3(0, 1, 0) }] } }))).toMatchObject({ host: 'points' });
    const tree = hostTree();
    tree.growth = 0.7;
    const rider = createPlant(ivy, { seed: 1, host: { objects: [tree] } });
    expect(bakePlant(rider).name).toBe('Test Ivy');
    expect(host(rider)).toMatchObject({ host: 'tree', hostGrowth: 0.7 });
  });
});

/** The world-space bounds of what a group draws. */
const boundsOf = (object: Object3D) => {
  object.updateWorldMatrix(true, true);
  return new Box3().setFromObject(object);
};

describe('bakePlant: Climbers and their Host', () => {
  it('bakes a Climber in its own space, lined up with the live one, without Host meshes', () => {
    const host = wall();
    const plant = createPlant(ivy, { seed: 11, host: { objects: [host] } });
    plant.position.set(1, 0, 2);
    const baked = bakePlant(plant);
    expect(baked.children.every((c) => c instanceof Mesh && c.name !== host.name && c.geometry !== host.geometry)).toBe(true);
    // Placed where the live Climber stands, the bake covers what the live one draws.
    baked.position.copy(plant.position);
    const strands = baked.getObjectByName('strands')!;
    plant.updateMatrixWorld(true);
    const live = new Box3().setFromBufferAttribute(new BufferAttribute(plant.data.wood.positions, 3)).applyMatrix4(plant.matrixWorld);
    expectBoxClose(boundsOf(strands), live);
  });

  it('carries the Climbers riding a Tree as named child groups where they stand, and climbers: false drops them', () => {
    const tree = hostTree();
    const rider = createPlant(ivy, { seed: 1, host: { objects: [tree] } });
    const baked = bakePlant(tree);
    const group = baked.getObjectByName('Test Ivy')!;
    expect(group.parent).toBe(baked);
    expect(parts(group)).toMatchObject({ strands: 'wood', climberLeaves: 'leaves' });
    expect(group.userData).toMatchObject({ habit: 'climber', host: 'tree', hostGrowth: 1 });
    // Placed where the live Tree stands, the riding ivy sits where the live (and the separately baked) Climber is.
    baked.position.copy(tree.position);
    expectBoxClose(boundsOf(group), boundsOf(bakePlant(rider)));
    expect(baked.getObjectByName('leaves')!.parent).toBe(baked);

    expect(bakePlant(tree, { climbers: false }).getObjectByName('Test Ivy')).toBeUndefined();
    rider.dispose();
    expect(bakePlant(tree).getObjectByName('Test Ivy')).toBeUndefined();
  });

  it("bakes a riding Climber's Host Growth away: a young Tree carries young ivy, at the Tree's baked Growth", () => {
    const tree = hostTree();
    createPlant(ivy, { seed: 1, host: { objects: [tree] } });
    const young = bakePlant(tree, { growth: 0.4 }).getObjectByName('Test Ivy')!;
    expect(young.userData).toMatchObject({ hostGrowth: 0.4, growth: 1 });
    const full = bakePlant(tree).getObjectByName('Test Ivy')!;
    const height = (o: Object3D) => boundsOf(o).getSize(new Vector3()).y;
    expect(height(young)).toBeLessThan(height(full) * 0.8);
  });
});

function expectBoxClose(actual: Box3, expected: Box3, digits = 3) {
  for (const key of ['min', 'max'] as const) {
    for (const axis of ['x', 'y', 'z'] as const) expect(actual[key][axis]).toBeCloseTo(expected[key][axis], digits);
  }
}

const attribute = (object: Object3D | undefined, name: string) => (object as Mesh).geometry.getAttribute(name);

describe('bakePlant: windAttributes', () => {
  it('are off by default', () => {
    const tree = createTree(lowPoly.broadleaf, { seed: 4 });
    for (const mesh of meshesOf(bakePlant(tree))) expect(Object.keys(mesh.geometry.attributes).filter((n) => n.startsWith('_wind'))).toEqual([]);
  });

  it('give every mesh its Wind weights, random and phase point: the trunk barely sways at the ground, leaves flutter, wood never', () => {
    const tree = createTree(lowPoly.apply({ ...lowPoly.broadleaf, fruit: { type: 'round', count: 2, size: 0.2 } }), { seed: 2, season: 0.6 });
    const baked = bakePlant(tree, { windAttributes: true });
    expect(baked.userData.windAttributes).toBe(true);
    const climber = bakePlant(createPlant(ivy, { seed: 11, host: { objects: [wall()] } }), { season: 0.5, windAttributes: true });
    for (const mesh of [...meshesOf(baked), ...meshesOf(climber)]) {
      expect(mesh.geometry.getAttribute('_wind').itemSize).toBe(3);
      expect(mesh.geometry.getAttribute('_wind_origin').itemSize).toBe(3);
      expect(mesh.geometry.getAttribute('_wind_random').itemSize).toBe(1);
      expect(mesh.geometry.getAttribute('_wind_phase').itemSize).toBe(3);
    }
    const wood = baked.getObjectByName('wood') as Mesh;
    const position = wood.geometry.getAttribute('position');
    const wind = wood.geometry.getAttribute('_wind');
    for (let v = 0; v < wind.count; v++) {
      expect(wind.getZ(v)).toBe(0);
      if (position.getY(v) < 0.05) expect(wind.getX(v)).toBeLessThan(0.01);
    }
    const flutter = attribute(baked.getObjectByName('leaves'), '_wind');
    expect(Math.max(...Array.from({ length: flutter.count }, (_, v) => flutter.getZ(v)))).toBeGreaterThan(0.5);
  });

  it("let a riding Climber's clinging vertices carry the Wind weights of the wood they cling to", () => {
    const tree = hostTree();
    createPlant(ivy, { seed: 1, host: { objects: [tree] } });
    const baked = bakePlant(tree, { windAttributes: true });
    const wood = baked.getObjectByName('wood') as Mesh;
    const strands = baked.getObjectByName('Test Ivy')!.getObjectByName('strands') as Mesh;
    const hostWind = strands.geometry.getAttribute('_host_wind');
    const hostPhase = strands.geometry.getAttribute('_host_phase');
    const [woodWind, woodPhase] = [wood.geometry.getAttribute('_wind'), wood.geometry.getAttribute('_wind_phase')];
    let riding = 0;
    for (let v = 0; v < hostWind.count; v += 7) {
      if (hostWind.getZ(v) !== 1) continue;
      riding++;
      // The Tree's wood vertex nearest the point the ivy clings to sways with the trunk about as much.
      const at = new Vector3().fromBufferAttribute(hostPhase, v);
      let nearest = 0;
      for (let w = 1; w < woodPhase.count; w++) {
        if (at.distanceToSquared(new Vector3().fromBufferAttribute(woodPhase, w)) < at.distanceToSquared(new Vector3().fromBufferAttribute(woodPhase, nearest))) nearest = w;
      }
      expect(Math.abs(hostWind.getX(v) - woodWind.getX(nearest))).toBeLessThan(0.1);
    }
    expect(riding).toBeGreaterThan(10);
  });
});

/**
 * Replays Growth `g` (and a riding Climber's Host Growth `hostGrowth`) on a mesh baked with `growthAttributes`, as
 * the README tells another engine to, with its constants (sapling scale 0.2, sapling thickness 0.4).
 */
function replay(mesh: Mesh, g: number, plantScale: boolean, hostGrowth = 1): Box3 {
  const geometry = mesh.geometry;
  const get = (name: string) => geometry.getAttribute(name);
  const [position, window, origin, thicken, twig, twigOrigin] = ['position', '_growth', '_growth_origin', '_growth_thicken', '_twig_growth', '_twig_origin'].map(get);
  const [hostWindow, hostOrigin, hostThicken] = ['_host_growth', '_host_origin', '_host_thicken'].map(get);
  const hostBase = mesh.userData.hostBase as number[] | undefined;
  const progress = (start: number, end: number, x = g) => Math.min(Math.max((x - end) / Math.max(end - start, 1e-5) + 1, 0), 1);
  const smooth = (p: number) => p * p * (3 - 2 * p);
  const grown: Vector3[] = [];
  for (let v = 0; v < position!.count; v++) {
    const twigP = twig ? smooth(progress(twig.getX(v), twig.getY(v))) : 1;
    const own = progress(window!.getX(v), window!.getY(v));
    const shrink = 1 - (twig ? (1 - (1 - own) ** 2) * twigP : smooth(own));
    const p = new Vector3().fromBufferAttribute(position!, v).addScaledVector(new Vector3().fromBufferAttribute(thicken!, v), -(0.6 - 0.6 * g));
    p.lerp(new Vector3().fromBufferAttribute(origin!, v), shrink);
    if (twig) p.lerp(new Vector3().fromBufferAttribute(twigOrigin!, v), 1 - twigP);
    if (plantScale) p.multiplyScalar(0.2 + 0.8 * g);
    if (hostWindow && hostWindow.getZ(v) === 1) {
      p.addScaledVector(new Vector3().fromBufferAttribute(hostThicken!, v), -(0.6 - 0.6 * hostGrowth));
      p.lerp(new Vector3().fromBufferAttribute(hostOrigin!, v), 1 - smooth(progress(hostWindow.getX(v), hostWindow.getY(v), hostGrowth)));
      p.lerp(new Vector3(...hostBase!), 1 - (0.2 + 0.8 * hostGrowth));
    }
    grown.push(p);
  }
  // Like the bake, leave out the triangles that have not sprouted yet (no area).
  const box = new Box3();
  const index = geometry.index;
  const corner = (i: number) => grown[index ? index.getX(i) : i]!;
  for (let t = 0; t < (index ?? position!).count; t += 3) {
    const [a, b, c] = [corner(t), corner(t + 1), corner(t + 2)];
    if (new Vector3().crossVectors(b!.clone().sub(a!), c!.clone().sub(a!)).lengthSq() < 1e-12) continue;
    box.expandByPoint(a!).expandByPoint(b!).expandByPoint(c!);
  }
  return box;
}

const meshBox = (mesh: Mesh) => new Box3().setFromBufferAttribute(mesh.geometry.getAttribute('position') as BufferAttribute);

describe('bakePlant: growthAttributes', () => {
  it('bake the full-grown Plant, from which the documented Growth replay gives the Plant at its Growth', () => {
    const tree = createTree(lowPoly.broadleaf, { seed: 4, growth: 0.45, season: 0.4 });
    const baked = bakePlant(tree, { growthAttributes: true });
    expect(baked.userData).toMatchObject({ growth: 0.45, growthAttributes: true });
    const full = bakePlant(tree, { growth: 1 });
    const young = bakePlant(tree);
    for (const name of ['wood', 'leaves']) {
      const mesh = baked.getObjectByName(name) as Mesh;
      expectBoxClose(meshBox(mesh), meshBox(full.getObjectByName(name) as Mesh));
      expectBoxClose(replay(mesh, 0.45, true), meshBox(young.getObjectByName(name) as Mesh), 2);
    }
  });

  it('let a riding Climber replay its own Growth and its Host Tree\'s', () => {
    const tree = hostTree();
    createPlant(ivy, { seed: 1, host: { objects: [tree] } });
    const strands = (growth: number, growthAttributes = false) =>
      bakePlant(tree, { growth, growthAttributes }).getObjectByName('Test Ivy')!.getObjectByName('strands') as Mesh;
    const mesh = strands(0.5, true);
    expect(mesh.parent!.userData).toMatchObject({ growth: 1, hostGrowth: 0.5, growthAttributes: true });
    expectBoxClose(meshBox(mesh), meshBox(strands(1)));
    // Its own Growth is capped by the Tree's (ADR 0025).
    expectBoxClose(replay(mesh, 0.5, false, 0.5), meshBox(strands(0.5)), 2);
  });

  it('are kept by the glTF export, with the Wind attributes', async () => {
    const uninstall = installGltfExporterGlobals();
    try {
      const tree = hostTree();
      createPlant(ivy, { seed: 1, host: { objects: [tree] } });
      const gltf = (await exportBakedPlant(tree, { binary: false, windAttributes: true, growthAttributes: true })) as {
        nodes: { name: string; mesh?: number }[];
        meshes: { primitives: { attributes: Record<string, number> }[] }[];
      };
      const names = (name: string) => Object.keys(gltf.meshes[gltf.nodes.find((n) => n.name === name)!.mesh!]!.primitives[0]!.attributes);
      const plain = ['_GROWTH', '_GROWTH_ORIGIN', '_GROWTH_THICKEN', '_WIND', '_WIND_ORIGIN', '_WIND_PHASE', '_WIND_RANDOM'];
      expect(names('wood')).toEqual(expect.arrayContaining(plain));
      expect(names('leaves')).toEqual(expect.arrayContaining([...plain, '_TWIG_GROWTH', '_TWIG_ORIGIN']));
      expect(names('strands')).toEqual(expect.arrayContaining([...plain, '_HOST_GROWTH', '_HOST_ORIGIN', '_HOST_THICKEN', '_HOST_WIND', '_HOST_PHASE']));
    } finally {
      uninstall();
    }
  });
});
