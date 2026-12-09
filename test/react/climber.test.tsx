// The Climber's createPlant options on <Plant>, and the Forest's dress / climberGrowth on <Forest> (#206 review).
import { afterEach, describe, expect, it, vi } from 'vitest';
import ReactThreeTestRenderer from '@react-three/test-renderer';
import { BoxGeometry, Mesh, MeshBasicMaterial } from 'three/webgpu';
import { createTree, DEFAULT_CLIMBER_LIGHT, Wind, type Forest as ForestObject, type Plant as PlantObject, type Vec3 } from '../../src/index';
import { Forest, Plant } from '../../src/react';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Renderer = Awaited<ReturnType<typeof ReactThreeTestRenderer.create>>;

/** A stand-in WebGPURenderer (see tree.test.tsx). */
const gl = async () => ({ render() {}, setSize() {}, setPixelRatio() {}, isWebGPURenderer: true }) as never;

const ivy = { schemaVersion: 4, habit: 'climber' as const, climber: { reach: [2, 3] as [number, number], leaders: 2 } };
const tree = { schemaVersion: 4, habit: 'tree' as const, tree: { trunk: { length: 5, lengthVariation: 0, bend: 0 }, branches: [{ count: 3 }] }, leaves: { count: 2 } };

/** A 4 m wide wall whose front face is 12.5 cm behind the origin. */
function wall(): Mesh {
  const mesh = new Mesh(new BoxGeometry(4, 3.5, 0.5), new MeshBasicMaterial());
  mesh.position.set(0, 1.25, -0.375);
  mesh.updateMatrixWorld();
  return mesh;
}

let renderer: Renderer | undefined;
afterEach(async () => {
  await renderer?.unmount();
  renderer = undefined;
});

function scenePlant(r: Renderer): PlantObject {
  const plants = r.scene.children.map((c) => c.instance).filter((o) => (o as Partial<PlantObject>).isPlant);
  expect(plants).toHaveLength(1);
  return plants[0] as PlantObject;
}

function sceneForest(r: Renderer): ForestObject {
  const forests = r.scene.children.map((c) => c.instance).filter((o) => (o as Partial<ForestObject>).isForest);
  expect(forests).toHaveLength(1);
  return forests[0] as ForestObject;
}

describe('<Plant> of a Climber', () => {
  it('grows over its `host`; a new Host calls setHost on the same Climber, the same one does not', async () => {
    const first = { objects: [wall()] };
    renderer = await ReactThreeTestRenderer.create(<Plant definition={ivy} seed={2} host={first} worker={false} />, { gl });
    const plant = scenePlant(renderer);
    expect(plant.hostKind).toBe('objects');
    const setHost = vi.spyOn(plant, 'setHost');

    await renderer.update(<Plant definition={ivy} seed={2} host={first} worker={false} />);
    await renderer.update(<Plant definition={ivy} seed={2} host={{ objects: [...first.objects] }} worker={false} />);
    expect(setHost).not.toHaveBeenCalled();

    const second = { objects: [wall()] };
    await renderer.update(<Plant definition={ivy} seed={2} host={second} worker={false} />);
    expect(scenePlant(renderer)).toBe(plant);
    expect(setHost).toHaveBeenCalledExactlyOnceWith(second);
    await renderer.update(<Plant definition={ivy} seed={2} worker={false} />);
    expect(setHost).toHaveBeenLastCalledWith(undefined);
    expect(plant.hostKind).toBe('none');
  });

  it('a new reach or mode creates a new Climber', async () => {
    const host = { objects: [wall()] };
    renderer = await ReactThreeTestRenderer.create(<Plant definition={ivy} seed={2} host={host} worker={false} />, { gl });
    const before = scenePlant(renderer);
    await renderer.update(<Plant definition={ivy} seed={2} host={host} worker={false} reach={1} />);
    const shorter = scenePlant(renderer);
    expect(shorter).not.toBe(before);
    await renderer.update(<Plant definition={ivy} seed={2} host={host} worker={false} reach={1} mode="climb" />);
    expect(scenePlant(renderer)).not.toBe(shorter);
  });

  it('`lod` on or off creates a new Climber; new distances only write plant.lod', async () => {
    const host = { objects: [wall()] };
    renderer = await ReactThreeTestRenderer.create(<Plant definition={ivy} seed={2} host={host} worker={false} />, { gl });
    expect(scenePlant(renderer).lod).toBeNull();
    await renderer.update(<Plant definition={ivy} seed={2} host={host} worker={false} lod />);
    const withLod = scenePlant(renderer);
    expect(withLod.lod).toEqual({ light: DEFAULT_CLIMBER_LIGHT, camera: null });
    await renderer.update(<Plant definition={ivy} seed={2} host={host} worker={false} lod={{ light: 7 }} />);
    expect(scenePlant(renderer)).toBe(withLod);
    expect(withLod.lod).toEqual({ light: 7, camera: null });
  });

  it('passes watchHost and transition to createPlant (a change creates a new Climber)', async () => {
    const host = { objects: [wall()] };
    renderer = await ReactThreeTestRenderer.create(<Plant definition={ivy} seed={2} host={host} worker={false} transition={0} />, { gl });
    const before = scenePlant(renderer);
    await renderer.update(<Plant definition={ivy} seed={2} host={host} worker={false} transition={0} watchHost={false} />);
    expect(scenePlant(renderer)).not.toBe(before);
  });
});

describe('<Plant> riding a Tree', () => {
  it("follows the Tree's Season and Wind unless the props give its own", async () => {
    const host = createTree(tree, { seed: 1, season: 0.6, wind: new Wind() });
    host.position.z = -0.4;
    renderer = await ReactThreeTestRenderer.create(<Plant definition={ivy} seed={2} host={{ objects: [host] }} worker={false} />, { gl });
    const plant = scenePlant(renderer);
    expect(plant.hostTree).toBe(host);
    expect(plant.followHostSeason).toBe(true);
    expect(plant.season).toBe(0.6);
    expect(plant.wind).toBe(host.wind);

    const own = new Wind();
    await renderer.update(<Plant definition={ivy} seed={2} host={{ objects: [host] }} season={0.2} wind={own} worker={false} />);
    expect(plant.followHostSeason).toBe(false);
    expect(plant.season).toBe(0.2);
    expect(plant.wind).toBe(own);

    await renderer.update(<Plant definition={ivy} seed={2} host={{ objects: [host] }} worker={false} />);
    expect(plant.followHostSeason).toBe(true);
    expect(plant.wind).toBe(host.wind);
  });
});

describe('<Forest> with a Climber', () => {
  const placements = [{ id: 'a', position: [0, 0, 0] as Vec3 }, { id: 'b', position: [6, 0, 0] as Vec3 }];

  it('dresses its Variants (`dress`); Climber Growth only writes a uniform, a new dressing rebuilds', async () => {
    const dress = { climber: ivy, share: 1 };
    renderer = await ReactThreeTestRenderer.create(<Forest definition={tree} variants={2} placements={placements} dress={dress} climberGrowth={0.3} />, { gl });
    const forest = sceneForest(renderer);
    expect(forest.variants.every((v) => v.climber !== null)).toBe(true);
    expect(forest.climberGrowth).toBeCloseTo(0.3);

    await renderer.update(<Forest definition={tree} variants={2} placements={placements} dress={{ ...dress }} climberGrowth={0.8} />);
    expect(sceneForest(renderer)).toBe(forest);
    expect(forest.climberGrowth).toBeCloseTo(0.8);

    await renderer.update(<Forest definition={tree} variants={2} placements={placements} climberGrowth={0.8} />);
    const bare = sceneForest(renderer);
    expect(bare).not.toBe(forest);
    expect(bare.variants.every((v) => v.climber === null)).toBe(true);
  });
});
