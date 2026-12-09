import { describe, expect, it } from 'vitest';
import { BoxGeometry, Mesh, MeshBasicMaterial, Vector3 } from 'three/webgpu';
import { createPlant, parseDefinition, type ClimberDefinition, type ClimberSkeleton, type ClimberStrand } from '@casmo/tree.js';
import { cutStrand, moveStrand, paintStrand } from './sculpts';
import { nearestStrandPoint, strandPivot } from './pick';

const ivy = parseDefinition({ schemaVersion: 4, habit: 'climber', climber: {} }) as ClimberDefinition;
/** A 3 m wide, 1.2 m high wall 10 cm behind the Rooting Point: the ivy climbs it and hangs over its top. */
function wall(): Mesh {
  const mesh = new Mesh(new BoxGeometry(3, 1.2, 0.3), new MeshBasicMaterial());
  mesh.position.set(0, 0.6, -0.25);
  mesh.updateMatrixWorld();
  return mesh;
}
const host = { objects: [wall()] };
const skeleton = (definition: ClimberDefinition, seed = 2) => createPlant(definition, { seed, host, worker: false, transition: 0 }).data.skeleton as ClimberSkeleton;
const strandOf = (s: ClimberSkeleton, id: string) => s.strands.find((strand) => strand.id === id);
const length = (strand: ClimberStrand) => strand.nodes.at(-1)!.distance - strand.nodes[0]!.distance;

const base = skeleton(ivy);

describe('picking a point on a Strand', () => {
  it('finds the Strand and the distance along it (from its own start) nearest a point', () => {
    const strand = base.strands.find((s) => s.level === 1 && s.nodes.length > 6)!;
    const [a, b] = [strand.nodes[4]!, strand.nodes[5]!];
    const mid = new Vector3(...a.position).lerp(new Vector3(...b.position), 0.5);
    const picked = nearestStrandPoint(base.strands, mid.toArray());
    expect(picked?.strand).toBe(strand.id);
    expect(picked?.distance).toBeCloseTo((a.distance + b.distance) / 2 - strand.nodes[0]!.distance, 2);
    expect(nearestStrandPoint([], [0, 0, 0])).toBeNull();
  });

  it('a Move turns a free part about its last cling: the pivot is the last holding node before the point, none where it holds', () => {
    // A Side Strand hanging free to its tip over the Wall's top (a Curtain).
    const holds = (n: ClimberStrand['nodes'][number]) => n.normal !== null || n.free === 0;
    const curtain = base.strands.find((s) => s.level === 1 && s.nodes.some((n) => n.free > 0.2) && !s.nodes.slice(s.nodes.findIndex((n) => n.free > 0.2)).some(holds))!;
    expect(curtain).toBeDefined();
    const free = curtain.nodes.findIndex((n) => n.free > 0.2);
    const at = curtain.nodes[free]!.distance - curtain.nodes[0]!.distance;
    const lastHold = curtain.nodes.slice(0, free).map(holds).lastIndexOf(true);
    expect(strandPivot(base.strands, curtain, at)).toEqual(curtain.nodes[lastHold]!.position);
    const clinging = curtain.nodes.findIndex((n) => n.normal !== null);
    expect(strandPivot(base.strands, curtain, curtain.nodes[clinging]!.distance - curtain.nodes[0]!.distance)).toBeNull();
  });
});

describe('Climber Sculpt edits (ADR 0031)', () => {
  it('Cut prunes a Strand at a point on the current Seed only', () => {
    const leader = base.strands[0]!;
    const cut = cutStrand(ivy, 2, leader.id, 0.5);
    expect(cut.climber.sculpts).toEqual([{ seed: 2, strand: leader.id, action: 'cut', distance: 0.5 }]);
    expect(length(strandOf(skeleton(cut), leader.id)!)).toBeLessThanOrEqual(0.5 + 1e-9);
    // Earlier Sculpts of that Seed past the cut go with it.
    const painted = paintStrand(ivy, 2, leader.id, 0.8, 0.2);
    expect(cutStrand(painted, 2, leader.id, 0.5).climber.sculpts).toEqual([{ seed: 2, strand: leader.id, action: 'cut', distance: 0.5 }]);
    expect(cutStrand(painted, 2, leader.id, 1).climber.sculpts).toHaveLength(2);
  });

  it('Leaves sets the coverage from a point on; painting the same point again replaces it', () => {
    const strand = base.strands[0]!.id;
    const bare = paintStrand(ivy, 2, strand, 0, 0);
    const leaves = (s: ClimberSkeleton) => s.leaves.filter((leaf) => leaf.branch === strand).length;
    expect(leaves(base)).toBeGreaterThan(0);
    expect(leaves(skeleton(bare))).toBe(0);
    expect(paintStrand(bare, 2, strand, 0, 0.5).climber.sculpts).toEqual([{ seed: 2, strand, action: 'leaves', distance: 0, coverage: 0.5 }]);
  });

  it('Move folds a repeated move of the same point into one Sculpt', () => {
    const quarter = { rotation: [0, 0, Math.sin(Math.PI / 8), Math.cos(Math.PI / 8)] as [number, number, number, number], scale: 1.2 };
    const once = moveStrand(ivy, 2, '0', 1, quarter);
    expect(once.climber.sculpts).toHaveLength(1);
    expect(once.climber.sculpts[0]).toMatchObject({ action: 'move', strand: '0', distance: 1, scale: 1.2 });
    expect((once.climber.sculpts[0] as { rotation: number[] }).rotation[2]).toBeCloseTo(Math.PI / 4);
    const twice = moveStrand(once, 2, '0', 1, quarter);
    expect(twice.climber.sculpts).toHaveLength(1);
    expect((twice.climber.sculpts[0] as { rotation: number[] }).rotation[2]).toBeCloseTo(Math.PI / 2);
    expect(twice.climber.sculpts[0]).toMatchObject({ scale: expect.closeTo(1.44) });
    expect(moveStrand(twice, 2, '0', 1.5, quarter).climber.sculpts).toHaveLength(2);
  });
});
