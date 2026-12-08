import { describe, expect, it } from 'vitest';
import { BoxGeometry, Mesh, MeshBasicMaterial, Object3D } from 'three/webgpu';
import { createPlant, hashPlantData, parseDefinition, type ClimberDefinitionInput, type ClimberSkeleton, type Plant, type StrandNode } from '../src/index';
import { evaluateSeason } from '../src/season';
import { climbingRose, parseSpecies, speciesNames } from '../src/species';
import { loadStyle, STYLE_NAMES } from '../src/styles/registry';

/** A Scrambler with the documented defaults otherwise. */
const rose: ClimberDefinitionInput = { schemaVersion: 4, habit: 'climber', climber: { climbs: 'scramble', reach: [3, 3.5], leaders: 4 } };

/** A 4 m wide wall `height` m high on the ground and 25 cm thick, its front face 35 cm behind the Rooting Point. */
function wall(height: number): Mesh {
  const mesh = new Mesh(new BoxGeometry(4, height, 0.25), new MeshBasicMaterial());
  mesh.position.set(0, height / 2, -0.475);
  return mesh;
}
const FACE = -0.35;
const BACK = -0.6;

const skeletonOf = (plant: Plant) => plant.data.skeleton as ClimberSkeleton;
const strandsOf = (plant: Plant) => skeletonOf(plant).strands;
const nodesOf = (plant: Plant): StrandNode[] => strandsOf(plant).flatMap((s) => s.nodes);
const highest = (plant: Plant) => Math.max(...nodesOf(plant).map((n) => n.position[1]));

describe('a Scrambler (climbs "scramble")', () => {
  it('is a way of climbing the Definition accepts', () => {
    expect(parseDefinition(rose).climber.climbs).toBe('scramble');
  });

  it('is the same for the same Seed and Host and different across Seeds', () => {
    const a = createPlant(rose, { seed: 1, host: { objects: [wall(1.4)] } });
    const b = createPlant(rose, { seed: 1, host: { objects: [wall(1.4)] } });
    const c = createPlant(rose, { seed: 2, host: { objects: [wall(1.4)] } });
    expect(hashPlantData(a.data)).toBe(hashPlantData(b.data));
    expect(hashPlantData(a.data)).not.toBe(hashPlantData(c.data));
  });

  it('roots in the ground at its own position and leans on a wall, arching over its top', () => {
    const top = 1.4;
    let over = 0;
    for (const seed of [1, 2, 3, 4]) {
      const plant = createPlant(rose, { seed, host: { objects: [wall(top)] } });
      expect(skeletonOf(plant).rootingPoint[1]).toBeLessThan(0.05);
      const nodes = nodesOf(plant);
      // It leans on the wall's front face…
      expect(nodes.some((n) => n.normal && n.normal[2] > 0.9 && Math.abs(n.position[2] - FACE) < 0.05), `seed ${seed} leans`).toBe(true);
      // …never pushes through it…
      expect(nodes.every((n) => n.position[2] > FACE - 0.01 || n.position[2] < BACK + 0.01 || n.position[1] > top - 0.01)).toBe(true);
      // …and does not stand up far above it: it arches over.
      expect(highest(plant)).toBeLessThan(top + 0.8);
      // Canes that came over the top come down behind the wall.
      if (nodes.some((n) => n.position[2] < BACK && n.position[1] < top - 0.2)) over++;
    }
    expect(over).toBeGreaterThanOrEqual(2);
  });

  it('rides the Host where it leans on it, and sways where it stands or hangs free', () => {
    const plant = createPlant(rose, { seed: 2, host: { objects: [wall(1.4)] } });
    const { wood } = plant.data;
    const { array, itemSize } = wood.attributes.aWind!;
    const sway = Array.from({ length: array.length / itemSize }, (_, v) => array[v * itemSize + 1]!);
    // On the face, between the ground and the top edge (where it springs free and sways).
    const onFace = sway.filter((_, v) => Math.abs(wood.positions[v * 3 + 2]! - FACE) < 0.025 && wood.positions[v * 3 + 1]! > 0.6 && wood.positions[v * 3 + 1]! < 1.25);
    expect(onFace.length).toBeGreaterThan(20);
    expect(onFace.every((w) => w === 0)).toBe(true);
    expect(Math.max(...sway)).toBeGreaterThan(0.3);
  });

  it('holds fast at Attachment Points, tied in so it climbs higher than it stands alone', () => {
    const tall = () => wall(3);
    const points = [
      { name: 'low', position: [0.2, 1.1, FACE] as [number, number, number] },
      { name: 'mid', position: [-0.1, 1.9, FACE] as [number, number, number] },
      { name: 'high', position: [0.1, 2.6, FACE] as [number, number, number] },
    ];
    const loose = createPlant(rose, { seed: 5, host: { objects: [tall()] } });
    const tied = createPlant(rose, { seed: 5, host: { objects: [tall()], points } });
    const held = nodesOf(tied).filter((n) => n.attachment !== undefined && n.free === 0);
    const reached = new Set(held.map((n) => n.attachment));
    expect(reached.has('low')).toBe(true);
    expect(reached.size).toBeGreaterThanOrEqual(2);
    // Where it is tied in it sits at the point, on the wall.
    for (const strand of strandsOf(tied)) {
      strand.nodes.forEach((node, i) => {
        if (i === 0 || node.attachment === undefined || strand.nodes[i - 1]!.attachment === node.attachment) return;
        const point = points.find((p) => p.name === node.attachment)!;
        expect(Math.hypot(...node.position.map((v, k) => v - point.position[k]!))).toBeLessThan(0.05);
      });
    }
    expect(highest(tied)).toBeGreaterThan(highest(loose) + 0.4);
    expect(highest(tied)).toBeGreaterThan(2.2);
  });

  it('with no Host arches over and sprawls on the ground', () => {
    for (const host of [undefined, { objects: [new Object3D()] }]) {
      const plant = createPlant(rose, { seed: 6, host });
      expect(skeletonOf(plant).groundCover).toBe(true);
      const nodes = nodesOf(plant);
      // Canes stand up first…
      expect(highest(plant)).toBeGreaterThan(0.5);
      expect(highest(plant)).toBeLessThan(2);
      // …arch over: a cane comes down well below its highest point…
      const arched = strandsOf(plant).filter((s) => {
        const ys = s.nodes.map((n) => n.position[1]);
        return Math.max(...ys) - ys[ys.length - 1]! > 0.3;
      });
      expect(arched.length).toBeGreaterThan(0);
      // …and sprawl on the ground away from the Rooting Point.
      const lying = nodes.filter((n) => n.normal?.[1] === 1 && n.position[1] < 0.05 && Math.hypot(n.position[0], n.position[2]) > 0.6);
      expect(lying.length).toBeGreaterThan(10);
      expect(nodes.every((n) => n.position[1] > -1e-6)).toBe(true);
    }
  });

  it('in Climber Mode climb never comes down behind the wall', () => {
    for (const seed of [1, 2, 3, 4]) {
      const plant = createPlant(rose, { seed, host: { objects: [wall(1.4)] }, mode: 'climb' });
      expect(nodesOf(plant).some((n) => n.position[2] < BACK && n.position[1] < 1.2)).toBe(false);
    }
  });
});

describe("Climbing Rose 'New Dawn'", () => {
  it('ships as a Scrambler with cup Flowers, round hips and compound leaves', () => {
    expect(speciesNames('climber')).toContain('climbing-rose');
    expect(parseSpecies(climbingRose)).toEqual(climbingRose);
    expect(climbingRose.climber.climbs).toBe('scramble');
    expect(climbingRose.flowers?.type).toBe('cup');
    expect(climbingRose.fruit?.type).toBe('round');
    expect(climbingRose.foliage.type).toBe('compound');
  });

  it('repeat-blooms: a June flush, then flowers again after a lull, and none in winter', async () => {
    const definition = (await loadStyle('realistic')).apply(climbingRose);
    const flowers = (season: number) => evaluateSeason(definition.season, season, 0).flowers;
    const peak = Math.max(...Array.from({ length: 101 }, (_, i) => flowers(i / 100)));
    // June (0.25..0.33) is the main flush.
    expect(flowers(0.29)).toBeCloseTo(peak, 5);
    // A second flush: after June it falls to a lull in July, then rises again in August.
    expect(flowers(0.38)).toBeLessThan(peak * 0.5);
    expect(flowers(0.45)).toBeGreaterThan(flowers(0.38) + 0.2);
    // Winter (Dec-Feb = 0.75..1) and early spring are bare of flowers.
    for (const season of [0.05, 0.8, 0.9, 0.98]) expect(flowers(season)).toBe(0);
  });

  it('is drawn by every Style as a Scrambler, deterministic per Seed', async () => {
    for (const name of STYLE_NAMES) {
      const style = await loadStyle(name);
      const definition = style.apply(climbingRose);
      expect(definition.climber.climbs, name).toBe('scramble');
      const host = () => ({ objects: [wall(1.6)] });
      const a = createPlant(definition, { seed: 3, host: host() });
      const b = createPlant(definition, { seed: 3, host: host() });
      expect(hashPlantData(a.data), name).toBe(hashPlantData(b.data));
      expect(hashPlantData(a.data), name).not.toBe(hashPlantData(createPlant(definition, { seed: 4, host: host() }).data));
      expect(a.data.leaves.positions.length, name).toBeGreaterThan(0);
      // Roses flower on new wood: cup Flowers and hips along most of its canes.
      expect(skeletonOf(a).flowers.length, name).toBeGreaterThan(3);
      expect(skeletonOf(a).fruit.length, name).toBeGreaterThan(0);
    }
  });
});
