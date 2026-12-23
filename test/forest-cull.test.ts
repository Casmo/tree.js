// GPU culling of a Forest's trees (`lod.cull`, ADR 0041): the settings and the view test the GPU mirrors.
// What it draws is checked on the GPU in e2e/forest-lod-cull.spec.ts.
import { describe, expect, it } from 'vitest';
import { Frustum, Matrix4, PerspectiveCamera } from 'three/webgpu';
import { createForest, type PlantDefinitionInput } from '../src/index';
import { inView } from '../src/forest/lod';

const definition: PlantDefinitionInput = { schemaVersion: 4, habit: 'tree', tree: { branches: [{ count: 2 }] }, leaves: { count: 1 } };
const forestWith = (cull?: boolean | { margin?: number }) => createForest(definition, [{ position: [0, 0, 0] }], { variants: 1, lod: { light: 10, impostor: 40, cull } });

describe('lod.cull', () => {
  it('is off by default', () => {
    expect(forestWith().lod!.cull).toBeNull();
    expect(forestWith(false).lod!.cull).toBeNull();
    expect(forestWith().lodUniforms!.cull.value).toBe(0);
  });

  it('takes true or a margin, and is live', () => {
    expect(forestWith(true).lod!.cull).toEqual({ margin: 0 });
    const forest = forestWith({ margin: 12 });
    expect(forest.lod!.cull).toEqual({ margin: 12 });
    expect(forest.lodUniforms!.cullMargin.value).toBe(12);
    forest.lod = { light: 5 };
    expect(forest.lod!.cull).toEqual({ margin: 12 });
    forest.lod = { cull: false };
    expect(forest.lod!.cull).toBeNull();
    expect(forest.lodUniforms!.cull.value).toBe(0);
  });

  it('refuses a bad margin and keeps the old settings', () => {
    const forest = forestWith({ margin: 3 });
    expect(() => (forest.lod = { light: 2, cull: { margin: -1 } })).toThrow(/cull\.margin/);
    expect(forest.lod).toMatchObject({ light: 10, cull: { margin: 3 } });
  });
});

describe('inView', () => {
  const camera = new PerspectiveCamera(60, 1, 0.1, 100);
  camera.updateMatrixWorld();
  const { planes } = new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  const view = planes.map(({ normal, constant }) => [normal.x, normal.y, normal.z, constant]);

  it('keeps what is in front, drops what is behind, beside or too far', () => {
    expect(inView(view, [0, 0, -10], 1)).toBe(true);
    expect(inView(view, [0, 0, 10], 1)).toBe(false);
    expect(inView(view, [50, 0, -10], 1)).toBe(false);
    expect(inView(view, [0, 0, -150], 1)).toBe(false);
  });

  it('keeps a tree whose middle is outside but whose crown reaches in', () => {
    expect(inView(view, [8, 0, -10], 1)).toBe(false);
    expect(inView(view, [8, 0, -10], 3)).toBe(true);
  });
});
