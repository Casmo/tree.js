// Per-Strand Detail Levels of a standalone Climber (ADR 0032): with `lod`, Strands far from the camera
// draw at Light detail and near ones at Full; without it nothing changes; on WebGL2 it is ignored.
import { describe, expect, it, vi } from 'vitest';
import { BoxGeometry, Mesh, MeshBasicMaterial, PerspectiveCamera, type BufferGeometry } from 'three/webgpu';
import { generateClimberLevels } from '../src/generator';
import { hostSurface } from '../src/host';
import { createPlant, hashPlantData, type ClimberDefinitionInput, type ClimberSkeleton, type Plant } from '../src/index';

const ivy: ClimberDefinitionInput = { schemaVersion: 4, habit: 'climber', climber: {} };

/** A long low wall along x (16 m), its front face at z = -0.125: ivy spreads along it to both sides. */
function longWall(): Mesh {
  const mesh = new Mesh(new BoxGeometry(16, 2, 0.5), new MeshBasicMaterial());
  mesh.position.set(0, 0.5, -0.375);
  return mesh;
}
const host = () => ({ objects: [longWall()] });

const webgpu = { isWebGPURenderer: true, backend: { isWebGPUBackend: true }, info: { frame: 1 } };
const webgl = { isWebGPURenderer: true, backend: { isWebGLBackend: true }, info: { frame: 1 } };

const PARTS = ['wood', 'leaves', 'fruit', 'flowers'] as const;

/** Draws every mesh of the plant once, as the renderer would (onBeforeRender, then the draw). */
function draw(plant: Plant, renderer: object, camera: PerspectiveCamera): void {
  plant.updateMatrixWorld(true);
  camera.updateMatrixWorld(true);
  plant.traverse((o) => {
    if (o instanceof Mesh) (o.onBeforeRender as (...args: unknown[]) => void)(renderer, null, camera, o.geometry, o.material, null);
  });
}

/** Indices a geometry draws: its draw range within its index buffer. */
function drawn(geometry: BufferGeometry): number {
  const count = geometry.getIndex()!.count;
  return Math.max(0, Math.min(geometry.drawRange.start + geometry.drawRange.count, count) - geometry.drawRange.start);
}

const lightOf = (mesh: Mesh) => mesh.children.find((c): c is Mesh => c instanceof Mesh && c.name === `${mesh.name} (Light)`) ?? null;

const cameraAt = (x: number, y: number, z: number) => {
  const camera = new PerspectiveCamera();
  camera.position.set(x, y, z);
  return camera;
};

describe('a standalone Climber without lod', () => {
  it('is generated and drawn as before', () => {
    const plain = createPlant(ivy, { seed: 1, host: host() });
    const off = createPlant(ivy, { seed: 1, host: host(), lod: false });
    expect(hashPlantData(off.data)).toBe(hashPlantData(plain.data));
    draw(plain, webgpu, cameraAt(40, 1, 2));
    for (const part of PARTS) {
      expect(plain[part].children).toHaveLength(0);
      expect(drawn(plain[part].geometry)).toBe(plain.data[part].indices.length);
    }
  });
});

describe('a standalone Climber with lod on WebGPU', () => {
  it('draws the Strands near the camera at Full and the far ones at Light', async () => {
    const plant = createPlant(ivy, { seed: 1, host: host(), lod: { light: 2 } });
    const skeleton = plant.data.skeleton as ClimberSkeleton;
    const xs = skeleton.strands.flatMap((s) => s.nodes.map((n) => n.position[0]));
    // It spreads well along the wall, so one end is far from a camera at the other.
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(1.5);
    const camera = cameraAt(Math.max(...xs) + 0.5, 1, 0.5);

    // The first frame finds the backend and draws in full; the Light meshes join after it.
    draw(plant, webgpu, camera);
    await Promise.resolve();
    draw(plant, { ...webgpu, info: { frame: 2 } }, camera);

    for (const part of ['wood', 'leaves'] as const) {
      const full = plant[part];
      const light = lightOf(full)!;
      expect(light).not.toBeNull();
      // Both levels draw some Strands; the near ones are at Full, the far ones at Light.
      expect(drawn(full.geometry)).toBeGreaterThan(0);
      expect(drawn(full.geometry)).toBeLessThan(plant.data[part].indices.length);
      expect(drawn(light.geometry)).toBeGreaterThan(0);
    }
    // Light is thinner: half the sides, about half the leaves.
    const light = lightOf(plant.leaves)!.geometry.getIndex()!.count;
    expect(light).toBeLessThan(plant.data.leaves.indices.length * 0.6);
    expect(light).toBeGreaterThan(plant.data.leaves.indices.length * 0.4);

    // With a farther Light distance (set live), every Strand is at Full again.
    plant.lod = { light: 40 };
    expect(plant.lod).toEqual({ light: 40, camera: null });
    draw(plant, { ...webgpu, info: { frame: 3 } }, camera);
    for (const part of ['wood', 'leaves'] as const) {
      expect(drawn(lightOf(plant[part])!.geometry)).toBe(0);
      expect(drawn(plant[part].geometry)).toBe(plant.data[part].indices.length);
    }
    // The Full level is the Climber generated without lod.
    expect(hashPlantData(plant.data)).toBe(hashPlantData(createPlant(ivy, { seed: 1, host: host() }).data));
  });
});

describe('a standalone Climber with lod on the WebGL2 fallback', () => {
  it('ignores lod with one warning and draws every Strand in full', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const plant = createPlant(ivy, { seed: 1, host: host(), lod: true });
    const camera = cameraAt(60, 1, 1);
    expect(() => draw(plant, webgl, camera)).not.toThrow();
    await Promise.resolve();
    draw(plant, { ...webgl, info: { frame: 2 } }, camera);
    expect(warn).toHaveBeenCalledTimes(1);
    for (const part of PARTS) {
      expect(plant[part].children).toHaveLength(0);
      expect(drawn(plant[part].geometry)).toBe(plant.data[part].indices.length);
    }
    warn.mockRestore();
  });
});

describe('a Climber\'s two Detail Levels', () => {
  it('share one routing, and every Strand\'s chunks cover each mesh exactly once', () => {
    const definition = createPlant(ivy).definition as Parameters<typeof generateClimberLevels>[0];
    const levels = generateClimberLevels(definition, 2, { host: hostSurface(host()) });
    const light = levels.light();
    expect(light.data.skeleton.strands).toEqual(levels.full.data.skeleton.strands);
    for (const level of [levels.full, light]) {
      for (const part of PARTS) {
        const covered = level.chunks[part].flat().sort((a, b) => a.start - b.start);
        let at = 0;
        for (const range of covered) {
          expect(range.start).toBe(at);
          at += range.count;
        }
        expect(at).toBe(level.data[part].indices.length);
      }
    }
    // A Strand's Light wood has about half the sides, at least 3 (3 of a Leader's default 5, of a Side Strand's 4).
    levels.full.data.skeleton.strands.forEach((strand, s) => {
      const count = (level: typeof light) => level.chunks.wood[s]!.reduce((n, r) => n + r.count, 0);
      expect(count(light)).toBe((count(levels.full) / (strand.level === 0 ? 5 : 4)) * 3);
    });
    // About half the leaves are kept, grown to keep the leaf area.
    expect(light.data.skeleton.leaves.length / levels.full.data.skeleton.leaves.length).toBeCloseTo(0.5, 1);
    const area = (level: typeof light) => level.data.skeleton.leaves.reduce((sum, leaf) => sum + leaf.size ** 2, 0);
    expect(area(light) / area(levels.full)).toBeCloseTo(1, 1);
  });
});
