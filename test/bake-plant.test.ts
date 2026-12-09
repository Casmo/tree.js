import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { BoxGeometry, Mesh, MeshBasicMaterial, Vector3, type Object3D } from 'three/webgpu';
import { bakePlant, createPlant, createTree, type ClimberDefinitionInput } from '../src/index';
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
