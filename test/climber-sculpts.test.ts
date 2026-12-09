import { describe, expect, it } from 'vitest';
import { BoxGeometry, Mesh, MeshBasicMaterial } from 'three/webgpu';
import { DefinitionError, parseDefinition, type ClimberDefinition, type ClimberSculpt } from '../src/definition';
import { createPlant, hashPlantData, type ClimberSkeleton, type ClimberStrand, type CreatePlantOptions, type Plant } from '../src/index';

/** A 4 m wide wall, 3 m high, whose front face is 12.5 cm behind the Rooting Point. */
function wall(height = 3.5): Mesh {
  const mesh = new Mesh(new BoxGeometry(4, height, 0.5), new MeshBasicMaterial());
  mesh.position.set(0, height / 2 - 0.5, -0.375);
  return mesh;
}
const SEED = 2;
const grown = (sculpts: ClimberSculpt[], options: CreatePlantOptions = {}) => createPlant(ivy(sculpts), { seed: SEED, host: { objects: [wall()] }, transition: 0, ...options });
const skeletonOf = (plant: Plant) => plant.data.skeleton as ClimberSkeleton;
const strandOf = (plant: Plant, id: string) => skeletonOf(plant).strands.find((s) => s.id === id);
/** A Strand's length from its own start, metres. */
const lengthOf = (strand: ClimberStrand) => strand.nodes[strand.nodes.length - 1]!.distance - strand.nodes[0]!.distance;

const ivy = (sculpts: unknown[] = []) => ({ schemaVersion: 4, habit: 'climber', climber: { sculpts: sculpts as ClimberSculpt[] } }) as const;

describe('Climber Sculpts in the Definition (ADR 0031)', () => {
  it('save and load in the climber Habit Block', () => {
    const sculpts: ClimberSculpt[] = [
      { seed: 3, strand: '0', distance: 1.2, action: 'cut' },
      { seed: 3, strand: '1.14', distance: 0.3, action: 'leaves', coverage: 0.4 },
      { seed: 3, strand: '2', distance: 2.5, action: 'move', rotation: [0.1, 0, -0.4], scale: 0.8 },
    ];
    const def = parseDefinition(ivy(sculpts)) as ClimberDefinition;
    expect(def.climber.sculpts).toEqual(sculpts);
    const reloaded = parseDefinition(JSON.parse(JSON.stringify(def))) as ClimberDefinition;
    expect(reloaded.climber.sculpts).toEqual(sculpts);
  });

  it.each([
    ['a branch path instead of a Strand', { seed: 1, path: '0', action: 'cut' }, 'climber.sculpts[0].path'],
    ['a Strand id deeper than a Side Strand', { seed: 1, strand: '0.1.2', distance: 0, action: 'cut' }, 'climber.sculpts[0].strand'],
    ['a negative distance', { seed: 1, strand: '0', distance: -1, action: 'cut' }, 'climber.sculpts[0].distance'],
    ['coverage above 1', { seed: 1, strand: '0', distance: 0, action: 'leaves', coverage: 2 }, 'climber.sculpts[0].coverage'],
    ['a zero Move scale', { seed: 1, strand: '0', distance: 0, action: 'move', rotation: [0, 0, 0], scale: 0 }, 'climber.sculpts[0].scale'],
    ['the old action delete', { seed: 1, strand: '0', distance: 0, action: 'delete' }, 'climber.sculpts[0].action'],
  ])('refuses %s', (_, sculpt, path) => {
    let error: unknown;
    try {
      parseDefinition(ivy([sculpt]));
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(DefinitionError);
    expect((error as DefinitionError).field).toBe(path);
  });
});

describe('Climber Sculpts on a Climber (ADR 0031)', () => {
  const plain = grown([]);
  const leader = strandOf(plain, '0')!;
  const sides = skeletonOf(plain).strands.filter((s) => s.parent === '0');

  it('Cut prunes a Strand from its point onward, with the Side Strands growing past it', () => {
    expect(lengthOf(leader)).toBeGreaterThan(2);
    const at = 1;
    const cut = grown([{ seed: SEED, strand: '0', distance: at, action: 'cut' }]);
    const pruned = strandOf(cut, '0')!;
    expect(lengthOf(pruned)).toBeLessThanOrEqual(at + 1e-9);
    expect(lengthOf(pruned)).toBeGreaterThan(at - 0.1);
    // What is left is the same Strand up to the point.
    expect(pruned.nodes).toEqual(leader.nodes.slice(0, pruned.nodes.length));
    const kept = skeletonOf(cut).strands.filter((s) => s.parent === '0').map((s) => s.id);
    expect(kept.length).toBeGreaterThan(0);
    expect(kept.length).toBeLessThan(sides.length);
    expect(kept).toEqual(sides.filter((s) => s.nodes[0]!.distance < at).map((s) => s.id));
    // Every other Strand is untouched, and leaves on the cut-off part are gone.
    for (const strand of skeletonOf(plain).strands.filter((s) => s.id !== '0' && s.parent !== '0')) expect(strandOf(cut, strand.id)).toEqual(strand);
    const leavesOn = (plant: Plant) => skeletonOf(plant).leaves.filter((l) => l.branch === '0').length;
    expect(leavesOn(cut)).toBeGreaterThan(0);
    expect(leavesOn(cut)).toBeLessThan(leavesOn(plain));
    expect(cut.data.wood.positions.length).toBeLessThan(plain.data.wood.positions.length);
  });

  it('Cut at distance 0 removes the whole Strand; a Side Strand cut leaves its Leader', () => {
    const gone = grown([{ seed: SEED, strand: '0', distance: 0, action: 'cut' }]);
    expect(skeletonOf(gone).strands.some((s) => s.id === '0' || s.parent === '0')).toBe(false);
    expect(skeletonOf(gone).leaves.some((l) => l.branch === '0' || l.branch.startsWith('0.'))).toBe(false);
    const side = sides[0]!;
    const noSide = grown([{ seed: SEED, strand: side.id, distance: 0, action: 'cut' }]);
    expect(strandOf(noSide, side.id)).toBeUndefined();
    expect(strandOf(noSide, '0')).toEqual(leader);
  });

  it('Leaves sets the leaf coverage from its point onward, with the Side Strands growing past it', () => {
    const at = 1;
    const leavesOf = (plant: Plant) => skeletonOf(plant).leaves;
    /** A leaf's distance along its Strand from the Strand's start. */
    const along = (plant: Plant, leaf: { branch: string; attach: number }) => leaf.attach * lengthOf(strandOf(plant, leaf.branch)!);
    const past = (plant: Plant) => (leaf: { branch: string; attach: number }) =>
      (leaf.branch === '0' && along(plant, leaf) >= at) || sides.some((s) => s.id === leaf.branch && s.nodes[0]!.distance >= at);
    const ids = (plant: Plant) => leavesOf(plant).map((l) => l.id);
    const bare = grown([{ seed: SEED, strand: '0', distance: at, action: 'leaves', coverage: 0 }]);
    const half = grown([{ seed: SEED, strand: '0', distance: at, action: 'leaves', coverage: 0.5 }]);
    const affected = leavesOf(plain).filter(past(plain)).map((l) => l.id);
    expect(affected.length).toBeGreaterThan(20);
    expect(ids(bare)).toEqual(ids(plain).filter((id) => !affected.includes(id)));
    // Half coverage keeps about half of them, and more coverage only ever adds leaves.
    const kept = ids(half).filter((id) => affected.includes(id));
    expect(kept.length / affected.length).toBeGreaterThan(0.3);
    expect(kept.length / affected.length).toBeLessThan(0.7);
    expect(ids(half)).toEqual(expect.arrayContaining(ids(bare)));
    // A later Sculpt further on sets (not multiplies) the coverage there; the Strands stay as they were.
    const repainted = grown([
      { seed: SEED, strand: '0', distance: at, action: 'leaves', coverage: 0 },
      { seed: SEED, strand: '0', distance: 2, action: 'leaves', coverage: 1 },
    ]);
    expect(leavesOf(repainted).filter((l) => l.branch === '0' && along(repainted, l) >= 2).length).toBeGreaterThan(0);
    expect(leavesOf(repainted).filter((l) => l.branch === '0' && along(repainted, l) >= at && along(repainted, l) < 2)).toEqual([]);
    expect(skeletonOf(bare).strands).toEqual(skeletonOf(plain).strands);
  });

  it('only acts on the Seed it was made on', () => {
    const other = grown([{ seed: SEED + 1, strand: '0', distance: 0, action: 'cut' }]);
    expect(hashPlantData(other.data)).toBe(hashPlantData(plain.data));
    expect(skeletonOf(other).dormant).toEqual([]);
  });
});
