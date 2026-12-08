// Habits in Tree Shader Hooks, Tree Effects and the Plant ID (#225, ADR 0036): the hook input `habit`, a
// Climber's `plantPosition` (its Rooting Point), no Ground Tint on Climbers, a riding Climber sharing its Host
// Tree's Plant ID and outline selection, and the part and Habit at a picked pixel.
import { describe, expect, it, vi } from 'vitest';
import { BoxGeometry, Mesh, MeshBasicMaterial, Vector3, type Node } from 'three/webgpu';
import { modelWorldMatrix } from 'three/tsl';
import { createPlant, createTree, type ClimberDefinitionInput, type ClimberSkeleton, type PlantShaderHook, type PlantShaderInput, type ShrubDefinitionInput } from '../../src/index';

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
