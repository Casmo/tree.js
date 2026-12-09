// A riding Climber on a Dressed Variant's Impostor (ADR 0032, 0036, #234): far ivy texels are the Climber's
// in the hook input `habit` and in the part and Habit at a pixel, so a click on far ivy opens the Climber.
import { describe, expect, it, vi } from 'vitest';
import { InstancedMesh, Mesh, type Material, type MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import { createForest, type Forest, type ForestPlacement, type PlantDefinitionInput, type PlantShaderHook } from '../src/index';
import { PLANT_PART, plantPartMRT, plantPixelOf } from '../src/effects';
import { plantClimberMaskOf } from '../src/effects/mask';
import { impostorHookTarget } from '../src/forest/impostor-material';

const tree: PlantDefinitionInput = {
  schemaVersion: 4,
  habit: 'tree',
  tree: { trunk: { length: 5, lengthVariation: 0, bend: 0 }, branches: [{ count: 3 }, { count: 2 }] },
  leaves: { count: 2 },
};
const ivy: PlantDefinitionInput = { schemaVersion: 4, habit: 'climber', climber: { reach: [2, 3], leaders: 2 } };
const placements: ForestPlacement[] = Array.from({ length: 12 }, (_, i) => ({ id: i, position: [(i % 4) * 2, 0, Math.floor(i / 4) * 2], rotation: i }));
const lod = { light: 10, impostor: 40, impostorAtlas: { frames: 4, size: 256 } };

/** A WebGPURenderer as the Forest sees it (see forest-habits.test.ts). */
function fakeRenderer() {
  const target = { isWebGPURenderer: true, backend: { isWebGPUBackend: true }, info: { frame: 1 }, compute: vi.fn(), render: vi.fn(), setRenderTarget: vi.fn() };
  return new Proxy(target, {
    get: (t, key) => (key in t ? t[key as keyof typeof t] : typeof key === 'string' && /^(get|set)[A-Z]/.test(key) ? () => undefined : undefined),
  });
}

/** A Forest of 4 Variants, 2 dressed with ivy, drawn once on WebGPU with its Impostors baked. */
async function dressedForest(options: { shaderHooks?: Forest['shaderHooks'] } = {}): Promise<Forest> {
  const forest = createForest(tree, placements, { variants: 4, seed: 5, lod, dress: { climber: ivy, share: 0.5 }, ...options });
  const renderer = fakeRenderer();
  forest.traverse((o) => {
    if (o instanceof InstancedMesh) (o.onBeforeRender as (...args: unknown[]) => void)(renderer, null, null, o.geometry, o.material, null);
  });
  await forest.lodReady;
  return forest;
}

/** Each Variant's Impostor card, with whether the Variant wears a Climber. */
function cards(forest: Forest): { mesh: Mesh; material: MeshStandardNodeMaterial; dressed: boolean }[] {
  return forest.variants.map((variant) => {
    const mesh = forest.children.find((o): o is Mesh => o instanceof Mesh && o.name === `forest impostor ${variant.index}`)!;
    return { mesh, material: mesh.material as MeshStandardNodeMaterial, dressed: variant.climber !== null };
  });
}

/** Every node of a node graph, each once (graphs share nodes, so a plain traverse explodes). */
function nodesOf(root: Node): Set<Node> {
  const seen = new Set<Node>();
  const visit = (node: Node): void => {
    if (seen.has(node)) return;
    seen.add(node);
    for (const child of node.getChildren()) visit(child as Node);
  };
  visit(root);
  return seen;
}

/** The names of the textures a node graph samples. */
function sampled(root: Node): string[] {
  return [...nodesOf(root)].flatMap((node) => {
    const n = node as unknown as { isTextureNode?: boolean; value?: { name?: string } };
    return n.isTextureNode && n.value?.name ? [n.value.name] : [];
  });
}

describe('a Dressed Variant’s Impostor', () => {
  it('knows per texel how much of it the riding Climber drew, from the climber atlas', async () => {
    const forest = await dressedForest();
    const all = cards(forest);
    expect(all.filter((c) => c.dressed)).toHaveLength(2);
    for (const { material, dressed } of all) {
      const share = impostorHookTarget(material).climber;
      expect(plantClimberMaskOf(material as Material)).toBe(share);
      if (dressed) expect(sampled(share!)).toContain('climber');
      else expect(share).toBeUndefined();
    }
    forest.dispose();
  });

  it('runs the hooks with habit `climber` for the ivy texels, and the Host’s Habit for the tree', async () => {
    const forest = await dressedForest();
    const hook = vi.fn<PlantShaderHook>(({ color }) => color);
    forest.shaderHooks = { leaves: hook };
    const calls = hook.mock.calls.map(([input]) => input);
    // Variant leaves (4 tree) + Climber leaves (2) + Impostor cards: 4 as tree, 2 more as climber (the dressed ones).
    expect(calls.filter((i) => i.habit === 'tree')).toHaveLength(8);
    expect(calls.filter((i) => i.habit === 'climber')).toHaveLength(4);
    // A dressed card's colour takes the Climber's result by the texel's Climber share.
    for (const { material, dressed } of cards(forest)) {
      const share = impostorHookTarget(material).climber;
      expect(share !== undefined && nodesOf(material.colorNode as Node).has(share)).toBe(dressed);
    }
    forest.dispose();
  });

  it('writes its own part and Habit code per object, which the Climber mask turns to the Climber’s per texel', async () => {
    const forest = await dressedForest();
    const output = plantPartMRT().outputNodes[PLANT_PART]!;
    for (const { mesh } of cards(forest)) {
      const uniforms = [...nodesOf(output)].filter((node) => (node as { isUniformNode?: boolean }).isUniformNode && node.updateType === 'object');
      expect(uniforms).toHaveLength(1);
      uniforms[0]!.update({ object: mesh, material: mesh.material } as never);
      const code = (uniforms[0] as unknown as { value: number }).value;
      // The card's own code is the Host's leaves; bark and the Climber are picked per fragment on the GPU.
      expect(plantPixelOf(code)).toEqual({ part: 'leaves', habit: 'tree' });
    }
    forest.dispose();
  });
});
