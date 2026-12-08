import { describe, expect, it } from 'vitest';
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, Object3D, SphereGeometry, Vector3 } from 'three/webgpu';
import { attachmentPointsFrom, createPlant, hashPlantData, type ClimberDefinitionInput, type ClimberSkeleton, type Plant } from '../src/index';

const ivy: ClimberDefinitionInput = { schemaVersion: 4, habit: 'climber', climber: {} };
type V = [number, number, number];

/** A 4 m wide wall, 3 m high above the ground and 50 cm thick, whose front face is 12.5 cm behind the Rooting Point. */
function wall(): Mesh {
  const mesh = new Mesh(new BoxGeometry(4, 3.5, 0.5), new MeshBasicMaterial());
  mesh.position.set(0, 1.25, -0.375);
  return mesh;
}
const FACE = -0.125;
/** A balcony planter 1 m long, 40 cm deep and high, whose soil (top) is at the Rooting Point. */
function planter(): Mesh {
  const mesh = new Mesh(new BoxGeometry(1, 0.4, 0.4), new MeshBasicMaterial());
  mesh.position.set(0, -0.2, 0);
  return mesh;
}

const skeletonOf = (plant: Plant) => plant.data.skeleton as ClimberSkeleton;
const nodesOf = (plant: Plant) => skeletonOf(plant).strands.flatMap((s) => s.nodes);
const distance = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
const nearest = (plant: Plant, point: V) => Math.min(...nodesOf(plant).map((n) => distance(n.position, point)));

describe('attachmentPointsFrom', () => {
  it('returns an Attachment Point for every attach_* empty, local to the empty', () => {
    const scene = new Group();
    const nail = new Object3D();
    nail.name = 'attach_nail';
    nail.position.set(1, 2, 3);
    const hook = new Object3D();
    hook.name = 'ATTACH_hook';
    const other = new Object3D();
    other.name = 'lamp';
    nail.add(hook);
    scene.add(nail, other);
    const points = attachmentPointsFrom(scene);
    expect(points.map((p) => p.name)).toEqual(['nail', 'hook']);
    expect(points[0]!.object).toBe(nail);
    expect(points[1]!.object).toBe(hook);
    for (const point of points) expect(new Vector3().copy(point.position as Vector3).length()).toBe(0);
    expect(attachmentPointsFrom(other)).toEqual([]);
  });
});

describe('Attachment Points', () => {
  const nail: V = [1.2, 1.8, FACE];

  it('draw nearby Strands to them, to cling there on the Host', () => {
    for (const seed of [1, 2, 3]) {
      // Without the point no Strand comes near that spot.
      expect(nearest(createPlant(ivy, { seed, host: { objects: [wall()] } }), nail)).toBeGreaterThan(0.3);
      const plant = createPlant(ivy, { seed, host: { objects: [wall()], points: [{ name: 'nail', position: nail }] } });
      const at = nodesOf(plant).filter((n) => distance(n.position, nail) < 0.02);
      expect(at.length, `seed ${seed}`).toBeGreaterThan(0);
      for (const node of at) {
        expect(node.attachment).toBe('nail');
        expect(node.normal![2]).toBeGreaterThan(0.9);
      }
      // An attractor, not a waypoint: not every Strand goes there.
      const strands = skeletonOf(plant).strands;
      expect(strands.filter((s) => s.nodes.some((n) => n.attachment === 'nail')).length).toBeLessThan(strands.length);
    }
  });

  it('move with their object when local to it, and accept three.js vectors', () => {
    const bracket = new Group();
    bracket.position.set(...nail);
    const holder = new Group();
    holder.add(bracket);
    const inParent = createPlant(ivy, { seed: 2, host: { objects: [wall()], points: [{ name: 'nail', position: nail }] } });
    const local = createPlant(ivy, { seed: 2, host: { objects: [wall()], points: [{ name: 'nail', position: new Vector3(), object: bracket }] } });
    expect(hashPlantData(local.data)).toBe(hashPlantData(inParent.data));

    holder.position.x = -2.4;
    const moved = createPlant(ivy, { seed: 2, host: { objects: [wall()], points: [{ name: 'nail', position: new Vector3(), object: bracket }] } });
    expect(nearest(moved, [-1.2, 1.8, FACE])).toBeLessThan(0.02);
    expect(nearest(moved, nail)).toBeGreaterThan(0.3);
  });

  it('string Strands through the air between them, sagging slightly, with no surfaces', () => {
    const height = 1.5;
    const points = ['a', 'b', 'c'].map((name, i) => ({ name, position: [i * 1.5, height, 0] as V }));
    for (const seed of [1, 2]) {
      const plant = createPlant({ ...ivy, climber: { reach: [5, 6] } }, { seed, host: { points } });
      const skeleton = skeletonOf(plant);
      expect(skeleton.groundCover).toBe(false);
      expect(skeleton.rootingPoint).toEqual([0, 0, 0]);
      expect(nodesOf(plant).every((n) => n.normal === null)).toBe(true);
      for (const point of points) expect(nearest(plant, point.position)).toBeLessThan(1e-9);
      // Between a and b the Strands hang below the line between the points, but not far.
      const between = nodesOf(plant).filter((n) => n.attachment === 'a' && n.position[0] > 0.6 && n.position[0] < 0.9);
      expect(between.length).toBeGreaterThan(0);
      for (const node of between) {
        expect(node.position[1]).toBeLessThan(height - 0.03);
        expect(node.position[1]).toBeGreaterThan(height - 0.4);
      }
    }
  });
});

describe('Climber Mode', () => {
  const tall = { ...ivy, climber: { reach: [4, 5] as [number, number] } };
  const free = (plant: Plant) => nodesOf(plant).filter((n) => n.normal === null).length;

  it('gives a different Climber per mode, each the same for the same Seed', () => {
    for (const objects of [[wall()], [planter()]]) {
      for (const seed of [1, 2]) {
        const hashes = (['auto', 'climb', 'trail'] as const).map((mode) => {
          const hash = hashPlantData(createPlant(tall, { seed, mode, host: { objects } }).data);
          expect(hashPlantData(createPlant(tall, { seed, mode, host: { objects } }).data)).toBe(hash);
          return hash;
        });
        expect(new Set(hashes).size).toBe(3);
        expect(hashes[0]).toBe(hashPlantData(createPlant(tall, { seed, host: { objects } }).data));
      }
    }
    expect(() => createPlant(ivy, { mode: 'hang' as never })).toThrow(RangeError);
  });

  it('climb never lets go of the Host; trail hangs from a planter in long Curtains', () => {
    for (const seed of [1, 2, 3]) {
      const host = { objects: [planter()] };
      const auto = createPlant(tall, { seed, host });
      expect(free(auto)).toBeGreaterThan(0);
      expect(free(createPlant(tall, { seed, host, mode: 'climb' }))).toBe(0);
      expect(free(createPlant(tall, { seed, host: { objects: [wall()] }, mode: 'climb' }))).toBe(0);

      const trail = createPlant(tall, { seed, host, mode: 'trail' });
      const lowest = (plant: Plant) => Math.min(...nodesOf(plant).map((n) => n.position[1]));
      expect(lowest(trail)).toBeLessThan(-2);
      expect(lowest(trail)).toBeLessThan(lowest(auto) - 1);
      expect(free(trail) / nodesOf(trail).length).toBeGreaterThan(0.5);
    }
  });
});

describe('Clear Zones', () => {
  /** True when the segment a → b passes through the box (sampled finely). */
  const throughBox = (a: readonly number[], b: readonly number[], min: V, max: V) =>
    Array.from({ length: 21 }, (_, i) => i / 20).some((t) =>
      [0, 1, 2].every((k) => {
        const x = a[k]! + (b[k]! - a[k]!) * t;
        return x >= min[k]! && x <= max[k]!;
      }),
    );

  it('stop Strands at their edge as if pruned, leaving the rest unchanged', () => {
    for (const seed of [1, 2, 3]) {
      const window = new Mesh(new BoxGeometry(1.2, 1, 0.4), new MeshBasicMaterial());
      window.position.set(0, 1.5, FACE);
      window.visible = false;
      const full = createPlant(ivy, { seed, host: { objects: [wall()] } });
      const cleared = createPlant(ivy, { seed, host: { objects: [wall()], clear: [window] } });
      const min: V = [-0.6, 1, FACE - 0.2];
      const max: V = [0.6, 2, FACE + 0.2];
      expect(skeletonOf(full).strands.some((s) => s.nodes.some((n, i) => i > 0 && throughBox(s.nodes[i - 1]!.position, n.position, min, max)))).toBe(true);
      const strands = skeletonOf(cleared).strands;
      for (const strand of strands) {
        strand.nodes.forEach((node, i) => {
          if (i > 0) expect(throughBox(strand.nodes[i - 1]!.position, node.position, min, max)).toBe(false);
        });
        // Every Strand is the same as without the zone, only cut shorter.
        const before = skeletonOf(full).strands.find((s) => s.id === strand.id)!;
        expect(before.nodes.slice(0, strand.nodes.length)).toEqual(strand.nodes);
      }
      // It stops at the edge: some Strand ends right next to the zone.
      const ends = strands.map((s) => s.nodes[s.nodes.length - 1]!.position);
      expect(ends.some((p) => p[0] > -0.7 && p[0] < 0.7 && p[1] > 0.9 && p[1] < 2.1)).toBe(true);
    }
  });

  it('read a sphere geometry as a sphere, in world space through its parents', () => {
    const parent = new Group();
    parent.position.set(0, 1, 0);
    const ball = new Mesh(new SphereGeometry(0.5), new MeshBasicMaterial());
    ball.position.set(0, 0.5, FACE);
    parent.add(ball);
    const plant = createPlant(ivy, { seed: 4, host: { objects: [wall()], clear: [ball] } });
    const centre: V = [0, 1.5, FACE];
    expect(Math.min(...nodesOf(plant).map((n) => distance(n.position, centre)))).toBeGreaterThan(0.5);
    // A box round the same sphere would clear its corners too: the sphere leaves them to the ivy.
    expect(nodesOf(plant).some((n) => Math.abs(n.position[0]) < 0.5 && Math.abs(n.position[1] - 1.5) < 0.5 && distance(n.position, centre) > 0.5)).toBe(true);
  });
});
