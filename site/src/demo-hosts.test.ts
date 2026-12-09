import { describe, expect, it } from 'vitest';
import { attachmentPointsFrom, createPlant, type ClimberSkeleton, type Plant } from '@casmo/tree.js';
import { Vector3 } from 'three/webgpu';
import lowPoly from '@casmo/tree.js/styles/low-poly';
import { loadSpecies } from '@casmo/tree.js/species';
import { demoHost, demoHostPoints, WALL_OFFSET, WALL_SIZE } from './demo-hosts';

const skeletonOf = (plant: Plant) => plant.data.skeleton as ClimberSkeleton;
const nodes = (plant: Plant) => skeletonOf(plant).strands.flatMap((strand) => strand.nodes);

describe('the Demo Hosts (ADR 0034, shared by the Tree Editor and the Tree Site)', () => {
  it('Common Ivy climbs the Wall and spills over its top as Curtains', async () => {
    const ivy = lowPoly.apply(await loadSpecies('common-ivy'));
    const wall = demoHost('wall');
    wall.updateMatrixWorld(true);
    const plant = createPlant(ivy, { seed: 1, host: { objects: [wall] }, worker: false });
    expect(skeletonOf(plant).groundCover).toBe(false);
    const all = nodes(plant);
    expect(all.some((node) => node.normal !== null && node.position[1] > 1)).toBe(true);
    // Over the top: hanging free behind the Wall's front face.
    expect(all.some((node) => node.normal === null && node.position[2] < -0.2)).toBe(true);
  });

  it('has Attachment Points along the top of the Wall, on both Demo Hosts', () => {
    for (const kind of ['wall', 'trellis'] as const) {
      const host = demoHost(kind);
      host.updateMatrixWorld(true);
      const points = attachmentPointsFrom(host);
      expect(points.map((point) => point.name)).toEqual(['top-1', 'top-2', 'top-3', 'top-4', 'top-5']);
      const world = points.map((point) => point.object!.getWorldPosition(new Vector3()));
      for (const position of world) {
        expect(position.y).toBeCloseTo(1.8);
        expect(position.z).toBeCloseTo(-0.1);
      }
      expect(world.map((position) => position.x)).toEqual([-1.2, -0.6, 0, 0.6, 1.2].map((x) => expect.closeTo(x)));
    }
  });

  it('a Scrambler is tied in at the Attachment Points on top of the Wall', async () => {
    const rose = lowPoly.apply(await loadSpecies('climbing-rose'));
    const wall = demoHost('wall');
    wall.updateMatrixWorld(true);
    const plant = createPlant(rose, { seed: 1, host: { objects: [wall], points: attachmentPointsFrom(wall) }, worker: false });
    expect(nodes(plant).some((node) => node.attachment?.startsWith('top-'))).toBe(true);
  });

  it('a Twiner winds round the Trellis slats and wires, never the Wall behind them', async () => {
    const wisteria = lowPoly.apply(await loadSpecies('chinese-wisteria'));
    const trellis = demoHost('trellis');
    trellis.updateMatrixWorld(true);
    const plant = createPlant(wisteria, { seed: 2, host: { objects: [trellis] }, worker: false });
    const twined = nodes(plant).filter((node) => node.twining?.support);
    expect(twined.length).toBeGreaterThan(20);
    for (const node of twined) expect(node.twining!.support!.radius * 2).toBeLessThan(0.05);
  });

  it('brings a few named preset Attachment Points: on top of the Wall, at the top of the Trellis', () => {
    const wall = demoHostPoints('wall');
    expect(wall.length).toBeGreaterThanOrEqual(2);
    for (const point of wall) {
      expect(point.position[1]).toBeCloseTo(WALL_SIZE.height);
      expect(point.position[2]).toBeCloseTo(-WALL_OFFSET);
    }
    expect(new Set(wall.map((point) => point.name)).size).toBe(wall.length);
    const trellis = demoHostPoints('trellis');
    expect(trellis.length).toBeGreaterThanOrEqual(2);
    // In front of the Wall, on the Trellis.
    for (const point of trellis) expect(point.position[2]).toBeGreaterThan(-WALL_OFFSET);
    // A fresh list each time, to edit freely.
    expect(demoHostPoints('wall')).not.toBe(wall);
  });

  it('Common Ivy reaches a preset point on top of the Wall', async () => {
    const ivy = lowPoly.apply(await loadSpecies('common-ivy'));
    const wall = demoHost('wall');
    wall.updateMatrixWorld(true);
    const points = demoHostPoints('wall');
    const plant = createPlant(ivy, { seed: 1, host: { objects: [wall], points }, worker: false });
    const reached = new Set(nodes(plant).map((node) => node.attachment).filter((name) => name !== undefined));
    expect(reached.size).toBeGreaterThan(0);
    for (const name of reached) expect(points.map((point) => point.name)).toContain(name);
  });
});
