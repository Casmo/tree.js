import { describe, expect, it } from 'vitest';
import { BoxGeometry, Mesh, MeshBasicMaterial, Scene, type Object3D } from 'three/webgpu';
import { chineseWisteria, clematisMontana, climbingRose, commonIvy } from '../src/species';
import { loadStyle } from '../src/styles/registry';
import { createPlant, hashPlantData, type ClimberSkeleton, type Host, type Plant, type PlantDefinitionInput } from '../src/index';

// GLOSSARY "Rooting Point": the Plant's own position, settled on the nearest Host surface, for every way of
// climbing (cling, twine, scramble).

/** A block sunk into the ground whose nearest face is `FACE` metres to the +x side of the Plant's position. */
const FACE = 0.4;
function block(): Mesh {
  const mesh = new Mesh(new BoxGeometry(0.5, 3, 2), new MeshBasicMaterial());
  mesh.position.set(FACE + 0.25, 1, 0);
  return mesh;
}

const skeletonOf = (plant: Plant) => plant.data.skeleton as ClimberSkeleton;
const realistic = await loadStyle('realistic');
const species: [string, PlantDefinitionInput][] = [
  ['Common Ivy (clings)', realistic.apply(commonIvy)],
  ['Chinese Wisteria (twines)', realistic.apply(chineseWisteria)],
  ['Clematis montana (twines)', realistic.apply(clematisMontana)],
  ['climbing rose (scrambles)', realistic.apply(climbingRose)],
];

/** A renderer as onBeforeRender sees it (the Host Watch only needs the call). */
const renderer = { isWebGPURenderer: true, info: { render: { frame: 0 } } };
function frame(plant: Plant): void {
  let root: Object3D = plant;
  while (root.parent) root = root.parent;
  root.updateMatrixWorld();
  for (const mesh of [plant.wood, plant.leaves]) (mesh.onBeforeRender as (...args: unknown[]) => void)(renderer, null, null, mesh.geometry, mesh.material, null);
}

describe.each(species)('the Rooting Point of %s', (_, definition) => {
  it('is its own position, settled on the nearest Host surface, and every Leader grows from it', () => {
    const plant = createPlant(definition, { seed: 4, host: { objects: [block()] } });
    const { rootingPoint, strands } = skeletonOf(plant);
    const [x, y, z] = rootingPoint;
    expect(x).toBeLessThan(FACE);
    expect(x).toBeGreaterThan(FACE - 0.05);
    expect([y, z]).toEqual([expect.closeTo(0, 6), expect.closeTo(0, 6)]);
    for (const leader of strands.filter((s) => s.parent === null)) expect(leader.nodes[0]!.position).toEqual(rootingPoint);
  });

  it('follows its Host when it moves near the Rooting Point: settled equals a fresh createPlant', async () => {
    const world = new Scene();
    const host: Host = { objects: [block()] };
    world.add(...host.objects!);
    const plant = createPlant(definition, { seed: 4, transition: 0, host });
    world.add(plant);
    frame(plant);
    host.objects![0]!.position.x += 0.2;
    frame(plant);
    await plant.settled;
    expect(skeletonOf(plant).rootingPoint[0]).toBeGreaterThan(FACE + 0.15);
    expect(hashPlantData(plant.data)).toBe(hashPlantData(createPlant(definition, { seed: 4, transition: 0, host }).data));
  });
});
