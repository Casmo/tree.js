// Habits in Tree Shader Hooks, Tree Effects and the Plant ID (#225, ADR 0036): the hook input `habit`, a
// Climber's `plantPosition` (its Rooting Point), no Ground Tint on Climbers, a riding Climber sharing its Host
// Tree's Plant ID and outline selection, and the part and Habit at a picked pixel.
import { describe, expect, it, vi } from 'vitest';
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, NearestFilter, NodeUpdateType, PerspectiveCamera, RedIntegerFormat, Scene, UnsignedIntType, Vector2, Vector3, Vector4, type Node, type Renderer } from 'three/webgpu';
import { modelWorldMatrix } from 'three/tsl';
import { createPlant, createTree, type ClimberDefinitionInput, type ClimberSkeleton, type Plant, type PlantShaderHook, type PlantShaderInput, type ShrubDefinitionInput } from '../../src/index';
import { createPlantEffects, PLANT_ID, PLANT_MASK, PLANT_PART, plantEffectsPass, plantFromId, plantIdMRT, plantIdOf, plantMaskMRT, plantPartMRT, plantPixelOf } from '../../src/effects';

const ivy: ClimberDefinitionInput = { schemaVersion: 4, habit: 'climber', climber: {} };
const shrub: ShrubDefinitionInput = { schemaVersion: 4, habit: 'shrub', shrub: {} };
const tree = { schemaVersion: 4, habit: 'tree', tree: { trunk: { length: 1.5, radius: 0.3 } } } as const;

/** A 4 m wide wall whose front face is 12.5 cm behind the origin. */
function wall(): Mesh {
  const mesh = new Mesh(new BoxGeometry(4, 3.5, 0.5), new MeshBasicMaterial());
  mesh.position.set(0, 1.25, -0.375);
  return mesh;
}

/** The inputs a hook on every part is given, one per part. */
function hookInputs(plant: { shaderHooks: unknown }): PlantShaderInput[] {
  const hook = vi.fn<PlantShaderHook>(({ color }) => color);
  plant.shaderHooks = { bark: hook, leaves: hook, fruit: hook, flowers: hook };
  return hook.mock.calls.map(([input]) => input);
}

describe('the hook input habit', () => {
  it('is the Plant’s Habit, a constant a hook can branch on', () => {
    const plants = { tree: createTree(tree, { seed: 1 }), shrub: createPlant(shrub, { seed: 1 }), climber: createPlant(ivy, { seed: 1, host: { objects: [wall()] } }) };
    for (const [habit, plant] of Object.entries(plants)) {
      const inputs = hookInputs(plant);
      expect(inputs).toHaveLength(4);
      for (const input of inputs) expect(input.habit).toBe(habit);
    }
    // One scene-wide hook shades ivy apart from the trunk it climbs.
    const host = createTree(tree, { seed: 1 });
    host.position.set(0, 0, -0.45);
    const rider = createPlant(ivy, { seed: 1, host: { objects: [host] } });
    const ivyBark = vi.fn<PlantShaderHook>(({ color }) => color);
    const treeBark = vi.fn<PlantShaderHook>(({ color }) => color);
    const byHabit: PlantShaderHook = (input) => (input.habit === 'climber' ? ivyBark(input) : treeBark(input));
    host.shaderHooks = { bark: byHabit };
    rider.shaderHooks = { bark: byHabit };
    expect(ivyBark).toHaveBeenCalledTimes(1);
    expect(treeBark).toHaveBeenCalledTimes(1);
    expect((ivyBark.mock.calls[0]![0].color as Node).isNode).toBe(true);
  });
});

/** Every node a node graph is built from. */
function nodesOf(node: Node): Node[] {
  const nodes = new Set<Node>();
  node.traverse((n) => nodes.add(n));
  return [...nodes];
}

describe('the hook input plantPosition of a Climber', () => {
  it('is its Rooting Point (settled on the Host), standalone and riding a Tree', () => {
    const host = createTree(tree, { seed: 1 });
    host.position.set(0, 0, -0.45);
    for (const objects of [[wall()], [host]]) {
      const plant = createPlant(ivy, { seed: 2, host: { objects } });
      const { rootingPoint } = plant.data.skeleton as ClimberSkeleton;
      // Settled on the Host, so not the Plant's origin.
      expect(Math.hypot(...rootingPoint)).toBeGreaterThan(0.05);
      for (const input of hookInputs(plant)) {
        const constants = nodesOf(input.plantPosition).flatMap((n) => {
          const value = (n as { value?: unknown }).value;
          return value instanceof Vector3 ? [value.toArray()] : [];
        });
        expect(constants).toContainEqual(rootingPoint);
        // Turned into world space with the Plant.
        expect(nodesOf(input.plantPosition).some((n) => n === modelWorldMatrix || (n as { scope?: string }).scope === 'worldMatrix')).toBe(true);
      }
    }
  });
});

/** The per-object uniform of an MRT output: the value it takes when `object` is drawn with its material. */
function perObject(output: Node, object: Mesh): unknown {
  const seen = new Set<Node>();
  let value: unknown;
  const visit = (node: Node): void => {
    if (seen.has(node)) return;
    seen.add(node);
    if (node.updateType === NodeUpdateType.OBJECT && (node as { isUniformNode?: boolean }).isUniformNode) {
      node.update({ object, material: object.material } as never);
      value = (node as unknown as { value: unknown }).value;
    }
    for (const child of node.getChildren()) visit(child as Node);
  };
  visit(output);
  return value instanceof Vector4 ? value.toArray() : value;
}

const partsOf = (plant: Plant) => [plant.wood, plant.leaves, plant.fruit, plant.flowers] as Mesh[];

describe('the Plant ID of Climbers and Shrubs', () => {
  const host = createTree(tree, { seed: 1 });
  host.position.set(0, 0, -0.45);
  const rider = createPlant(ivy, { seed: 2, host: { objects: [host] } });
  const drawn = plantIdMRT().outputNodes[PLANT_ID]!;

  it('a riding Climber writes its Host Tree’s ID, which resolves to the Tree', () => {
    expect(rider.hostTree).toBe(host);
    const id = plantIdOf(host)!;
    expect(plantIdOf(rider)).toBe(id);
    expect(plantFromId(id)).toBe(host);
    for (const mesh of [...partsOf(rider), ...partsOf(host)]) expect(perObject(drawn, mesh), mesh.name).toBe(id);
  });

  it('a Climber on a wall, a second Climber and a Shrub each get their own ID', () => {
    const plants = [createPlant(ivy, { seed: 2, host: { objects: [wall()] } }), createPlant(ivy, { seed: 3, host: { objects: [wall()] } }), createPlant(shrub, { seed: 1 })];
    const ids = plants.map((plant) => plantIdOf(plant)!);
    expect(new Set([...ids, plantIdOf(host)]).size).toBe(4);
    for (const [i, plant] of plants.entries()) {
      expect(plantFromId(ids[i]!)).toBe(plant);
      for (const mesh of partsOf(plant)) expect(perObject(drawn, mesh)).toBe(ids[i]);
    }
  });

  it('outline selection of a Host Tree includes the Climbers riding it', () => {
    const selectHost = plantMaskMRT([host]).outputNodes[PLANT_MASK]!;
    const selectRider = plantMaskMRT([rider]).outputNodes[PLANT_MASK]!;
    const parent = new Group().add(host);
    const selectParent = plantMaskMRT([parent]).outputNodes[PLANT_MASK]!;
    const other = createPlant(ivy, { seed: 2, host: { objects: [wall()] } });
    for (const mesh of partsOf(rider)) {
      expect((perObject(selectHost, mesh) as number[])[2], mesh.name).toBe(1);
      expect((perObject(selectParent, mesh) as number[])[2], mesh.name).toBe(1);
      expect((perObject(selectRider, mesh) as number[])[2], mesh.name).toBe(1);
    }
    // Selecting the Climber alone does not select its Host; a Climber on a wall is not selected with the Tree.
    expect((perObject(selectRider, host.wood as Mesh) as number[])[2]).toBe(0);
    for (const mesh of partsOf(other)) expect((perObject(selectHost, mesh) as number[])[2]).toBe(0);
  });
});

describe('the part and Habit at a pixel', () => {
  const host = createTree({ ...tree, fruit: { type: 'round', count: 3 }, flowers: { type: 'cup', count: 3 } }, { seed: 1 });
  host.position.set(0, 0, -0.45);
  const rider = createPlant(ivy, { seed: 2, host: { objects: [host] } });
  const lone = createPlant(shrub, { seed: 1 });
  const written = plantPartMRT().outputNodes[PLANT_PART]!;

  it('is written per drawn part and Habit, and 0 (nothing) for other objects', () => {
    const at = (mesh: Mesh) => plantPixelOf(perObject(written, mesh) as number);
    expect(at(rider.wood as Mesh)).toEqual({ part: 'bark', habit: 'climber' });
    expect(at(rider.leaves as Mesh)).toEqual({ part: 'leaves', habit: 'climber' });
    expect(at(host.wood as Mesh)).toEqual({ part: 'bark', habit: 'tree' });
    expect(at(host.leaves as Mesh)).toEqual({ part: 'leaves', habit: 'tree' });
    expect(at(host.fruit as Mesh)).toEqual({ part: 'fruit', habit: 'tree' });
    expect(at(host.flowers as Mesh)).toEqual({ part: 'flowers', habit: 'tree' });
    expect(at(lone.wood as Mesh)).toEqual({ part: 'bark', habit: 'shrub' });
    expect(perObject(written, wall())).toBe(0);
    expect(plantPixelOf(0)).toBeUndefined();
  });

  it('is an opt-in integer channel of the scene pass', () => {
    const input = plantEffectsPass(new Scene(), new PerspectiveCamera(), null, { plantPart: true });
    const texture = input.pass.getTexture(PLANT_PART);
    expect(input.plantPart?.value).toBe(texture);
    expect(texture).toMatchObject({ format: RedIntegerFormat, type: UnsignedIntType, magFilter: NearestFilter });
    expect(input.pass.options.samples).toBe(0);
    expect(Object.keys(plantEffectsPass(new Scene(), new PerspectiveCamera()).pass.getMRT()!.outputNodes)).not.toContain(PLANT_PART);
  });

  it('lets an app tell a riding Climber from its Host Tree when picking', async () => {
    // A renderer that reads back what the Climber's leaves wrote, in every channel.
    const values: Record<string, number> = { [PLANT_ID]: perObject(plantIdMRT().outputNodes[PLANT_ID]!, rider.leaves as Mesh) as number, [PLANT_PART]: perObject(written, rider.leaves as Mesh) as number };
    const renderer = {
      isWebGPURenderer: true,
      backend: {},
      getSize: (size: Vector2) => size.set(100, 100),
      readRenderTargetPixelsAsync: async (target: { textures: { name: string }[] }, _x: number, _y: number, _w: number, _h: number, index: number) => new Uint32Array([values[target.textures[index]!.name] ?? 0]),
    } as unknown as Renderer;
    const effects = createPlantEffects(renderer, new Scene(), new PerspectiveCamera(), { plantPart: true });
    expect(await effects.pick(5, 5)).toBe(host);
    expect(await effects.pickPart(5, 5)).toEqual({ plant: host, part: 'leaves', habit: 'climber' });
    await expect(createPlantEffects(renderer, new Scene(), new PerspectiveCamera(), { plantId: true }).pickPart(0, 0)).rejects.toThrow(/plantPart/);
  });
});
