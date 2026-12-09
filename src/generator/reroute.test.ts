import { describe, expect, it } from 'vitest';
import { BoxGeometry, Mesh, MeshBasicMaterial } from 'three/webgpu';
import { parseDefinition, type ClimberDefinition } from '../definition';
import { hostContext } from '../host';
import { buildClimber, hashPlantData, type HostChange } from './index';

const ivy = parseDefinition({ schemaVersion: 4, habit: 'climber', climber: {} }) as ClimberDefinition;
const rose = parseDefinition({ schemaVersion: 4, habit: 'climber', climber: { climbs: 'scramble' } }) as ClimberDefinition;

function box(width: number, height: number, depth: number, x: number, y: number, z: number): Mesh {
  const mesh = new Mesh(new BoxGeometry(width, height, depth), new MeshBasicMaterial());
  mesh.position.set(x, y, z);
  mesh.updateMatrixWorld();
  return mesh;
}
const wall = () => box(4, 3.5, 0.5, 0, 1.25, -0.375);

/** A change region round a box (in Climber space). */
const around = (mesh: Mesh): HostChange => {
  mesh.geometry.computeBoundingBox();
  const b = mesh.geometry.boundingBox!.clone().applyMatrix4(mesh.matrixWorld);
  return { surfaces: [{ min: b.min.toArray(), max: b.max.toArray() }], points: [] };
};
const union = (a: HostChange, b: HostChange): HostChange => ({ surfaces: [...a.surfaces, ...b.surfaces], points: [...a.points, ...b.points] });

describe('buildClimber: a per-Strand replay (ADR 0029)', () => {
  it('equals a fresh route on the changed Host, and replays only the Strands near the change', () => {
    for (const seed of [1, 2, 3]) {
      const before = { objects: [wall()] };
      const routed = buildClimber({ definition: ivy, seed, context: hostContext(before) });
      // A pipe down the wall's face near its right end, in the way of some Strands only.
      const post = box(0.1, 3, 0.1, 0.35, 1.5, -0.1);
      const after = { objects: [wall(), post] };
      const fresh = buildClimber({ definition: ivy, seed, context: hostContext(after) });
      const replayed = buildClimber({ definition: ivy, seed, context: hostContext(after), replay: { routing: routed.routing, change: around(post) } });
      expect(hashPlantData(replayed.levels.full.data), `seed ${seed}`).toBe(hashPlantData(fresh.levels.full.data));
      expect(hashPlantData(fresh.levels.full.data)).not.toBe(hashPlantData(routed.levels.full.data));
      const count = Object.keys(replayed.replayed).length;
      expect(count).toBeGreaterThan(0);
      expect(count).toBeLessThan(fresh.routing.strands.length);
    }
  });

  it('replays nothing for a change away from the plant, and everything for a change at the Rooting Point', () => {
    const routed = buildClimber({ definition: ivy, seed: 4, context: hostContext({ objects: [wall()] }) });
    const far = box(1, 1, 1, 20, 0, 0);
    const away = buildClimber({ definition: ivy, seed: 4, context: hostContext({ objects: [wall(), far] }), replay: { routing: routed.routing, change: around(far) } });
    expect(away.replayed).toEqual({});
    expect(hashPlantData(away.levels.full.data)).toBe(hashPlantData(routed.levels.full.data));

    // The wall moves 10 cm back: the Rooting Point moves, so every Strand is new.
    const old = wall();
    const moved = wall();
    moved.position.z -= 0.1;
    moved.updateMatrixWorld();
    const context = hostContext({ objects: [moved] });
    const all = buildClimber({ definition: ivy, seed: 4, context, replay: { routing: routed.routing, change: union(around(old), around(moved)) } });
    expect(Object.keys(all.replayed).length).toBe(all.routing.strands.length);
    expect(hashPlantData(all.levels.full.data)).toBe(hashPlantData(buildClimber({ definition: ivy, seed: 4, context }).levels.full.data));
  });

  it('replays Scramblers, Attachment Points and Clear Zones to the fresh result', () => {
    const zone = box(0.8, 0.8, 0.8, -0.6, 1.5, 0);
    const before = { objects: [wall()], points: [{ name: 'nail', position: [0.8, 1.6, -0.125] as [number, number, number] }] };
    const after = { ...before, clear: [zone], points: [{ name: 'nail', position: [0.4, 1.9, -0.125] as [number, number, number] }] };
    const change: HostChange = {
      surfaces: around(zone).surfaces,
      points: [
        { min: [0.8, 1.6, -0.125], max: [0.8, 1.6, -0.125] },
        { min: [0.4, 1.9, -0.125], max: [0.4, 1.9, -0.125] },
      ],
    };
    for (const definition of [ivy, rose]) {
      for (const seed of [5, 6]) {
        const routed = buildClimber({ definition, seed, context: hostContext(before) });
        const fresh = buildClimber({ definition, seed, context: hostContext(after) });
        const replayed = buildClimber({ definition, seed, context: hostContext(after), replay: { routing: routed.routing, change } });
        expect(hashPlantData(replayed.levels.full.data), `${definition.climber.climbs} seed ${seed}`).toBe(hashPlantData(fresh.levels.full.data));
      }
    }
  });

  it('replays a Twiner to the fresh result when a Support moves', () => {
    const twiner = parseDefinition({ schemaVersion: 4, habit: 'climber', climber: { climbs: 'twine' } }) as ClimberDefinition;
    const post = (x: number) => box(0.08, 2.5, 0.08, x, 1.25, -0.3);
    for (const seed of [1, 2]) {
      const far = post(1.2);
      const before = { objects: [post(0.1), far] };
      const routed = buildClimber({ definition: twiner, seed, context: hostContext(before) });
      const moved = post(0.4);
      const after = { objects: [moved, far] };
      const fresh = buildClimber({ definition: twiner, seed, context: hostContext(after) });
      expect(hashPlantData(fresh.levels.full.data)).not.toBe(hashPlantData(routed.levels.full.data));
      const replayed = buildClimber({ definition: twiner, seed, context: hostContext(after), replay: { routing: routed.routing, change: union(around(post(0.1)), around(moved)) } });
      expect(hashPlantData(replayed.levels.full.data), `seed ${seed}`).toBe(hashPlantData(fresh.levels.full.data));
    }
  });

  it('runs in steps, one Strand at a time, to the same result', async () => {
    const { climberSteps } = await import('./reroute');
    const context = hostContext({ objects: [wall()] });
    const steps = climberSteps({ definition: ivy, seed: 7, context });
    let count = 0;
    let next = steps.next();
    while (!next.done) {
      count++;
      next = steps.next();
    }
    expect(count).toBeGreaterThan(next.value.routing.strands.length - 1);
    expect(hashPlantData(next.value.levels.full.data)).toBe(hashPlantData(buildClimber({ definition: ivy, seed: 7, context }).levels.full.data));
  });
});
