import { describe, expect, it } from 'vitest';
import type { Mesh } from 'three/webgpu';
import { bakePlant, createPlant } from '../index';
import { parseDefinition, type TreeDefinition } from '../definition';
import { loadSpecies } from '../species';
import { applyStyle } from '../styles/apply';
import { STYLE_NAMES, type StyleName } from '../styles/names';
import { generateLightPlant, lightDefinition } from './light';
import type { SkeletonBranch, Vec3 } from './types';
import { generatePlant } from '.';

const SEEDS = [1, 7, 42, 99, 1234];
const STRAIGHT = { twist: 0, bend: 0, gravity: 0 };

/** An oak in `style` without Bend, Twist and Gravity, with `trunk` and `limbs` (its first branch level) on top. */
async function oak(style: StyleName, trunk: object, limbs: object = {}): Promise<TreeDefinition> {
  const species = await loadSpecies('oak');
  const [first, ...rest] = species.branches;
  const drawn = applyStyle(style, { ...species, trunk: { ...species.trunk, ...STRAIGHT, lengthVariation: 0, ...trunk }, branches: [{ ...first!, ...STRAIGHT, ...limbs }, ...rest] });
  return parseDefinition(drawn) as TreeDefinition;
}

const pointsOf = (branch: SkeletonBranch) => branch.points.map((p) => p.position);
const minus = (a: Vec3, b: Vec3) => a.map((c, i) => c - b[i]!) as Vec3;
const dot = (a: Vec3, b: Vec3) => a.reduce((sum, c, i) => sum + c * b[i]!, 0);
/** The angle at every joint, degrees. */
const joints = (points: Vec3[]) =>
  points.slice(2).map((p, i) => {
    const [a, b] = [minus(points[i + 1]!, points[i]!), minus(p, points[i + 1]!)];
    return (Math.acos(Math.min(1, dot(a, b) / Math.hypot(...a) / Math.hypot(...b))) * 180) / Math.PI;
  });
/** How often a branch turns to about the other side: its bends (change of direction) facing away from the one before. */
const turnsBack = (points: Vec3[]) => {
  const way = points.slice(1).map((p, i) => minus(p, points[i]!));
  const bends = way.slice(1).map((w, i) => minus(w, way[i]!));
  return bends.slice(1).filter((b, i) => dot(b, bends[i]!) < 0).length;
};

/** Edges of the trunk's mesh that run backwards from one ring to the next: the surface cuts through itself. */
function folds({ positions }: { positions: ArrayLike<number> }, sides: number, trunkHeight: number): number {
  const at = (i: number): Vec3 => [positions[i * 3]!, positions[i * 3 + 1]!, positions[i * 3 + 2]!];
  const size = sides + 1;
  // The trunk comes first in the wood, one ring (with a doubled seam vertex) after the other.
  let rings = 0;
  while (Math.hypot(...minus(at(rings * size), at(rings * size + sides))) < 1e-6 && at(rings * size)[1] <= trunkHeight + 1) rings++;
  let count = 0;
  for (let r = 0; r < rings - 1; r++) {
    const edges = Array.from({ length: sides }, (_, s) => minus(at((r + 1) * size + s), at(r * size + s)));
    const along = edges.reduce<Vec3>((sum, e) => sum.map((c, i) => c + e[i]!) as Vec3, [0, 0, 0]);
    count += edges.filter((e) => dot(e, along) < 0).length;
  }
  return count;
}

describe('Sweep', () => {
  it('curves the trunk smoothly to one side and about halfway back, also in the Styles that draw no Twist', async () => {
    for (const style of ['low-poly', 'stylized', 'painterly', 'realistic'] as const) {
      const definition = await oak(style, { sweep: 1 });
      for (const seed of SEEDS) {
        const points = pointsOf(generatePlant(definition, seed).skeleton.branches[0]!);
        const out = points.map(([x, , z]) => Math.hypot(x, z));
        const far = out.indexOf(Math.max(...out));
        const [x, , z] = points[far]!;
        const tip = points[points.length - 1]!;
        expect(out[far]! / tip[1], `${style} ${seed}`).toBeGreaterThan(0.4);
        const back = 1 - (tip[0] * x + tip[2] * z) / out[far]! ** 2;
        expect(back, `${style} ${seed}`).toBeGreaterThan(0.3);
        expect(back, `${style} ${seed}`).toBeLessThan(0.7);
        expect(Math.max(...joints(points)), `${style} ${seed}`).toBeLessThan(45);
      }
    }
  });

  it('winds a branch once more to the other side for every further Sweep', async () => {
    for (const style of ['low-poly', 'realistic'] as const) {
      for (const sweeps of [1, 2, 3, 4]) {
        const { skeleton } = generatePlant(await oak(style, {}, { sweep: 1, sweeps }), 7);
        for (const limb of skeleton.branches.filter((b) => b.level === 1)) expect(turnsBack(pointsOf(limb)), `${style} ${limb.path}`).toBe(sweeps);
      }
    }
  });

  it('changes nothing at 0, and moves no other draw: the branches stay on the same places', async () => {
    for (const style of STYLE_NAMES) {
      const plain = await oak(style, {});
      const { tree } = plain;
      const zero = parseDefinition({ ...plain, tree: { ...tree, trunk: { ...tree.trunk, sweep: 0, sweeps: 3 }, branches: tree.branches.map((b) => ({ ...b, sweep: 0 })) } });
      expect(generatePlant(zero, 7).wood.positions).toEqual(generatePlant(plain, 7).wood.positions);
      const attached = (d: TreeDefinition) => generatePlant(d, 7).skeleton.branches.map((b) => [b.path, b.attach]);
      expect(attached(await oak(style, { sweep: 1 }))).toEqual(attached(plain));
    }
  });

  it('keeps its curve at the Light Detail Level, and folds the trunk at neither level', async () => {
    for (const style of ['low-poly', 'stylized', 'painterly', 'realistic'] as const) {
      const definition = await oak(style, { sweep: 1, flare: 0.25 });
      for (const seed of SEEDS) {
        const full = generatePlant(definition, seed);
        const light = generateLightPlant(definition, seed);
        const points = pointsOf(full.skeleton.branches[0]!);
        expect(pointsOf(light.skeleton.branches[0]!)).toEqual(points);
        const top = Math.max(...points.map((p) => p[1]));
        expect(folds(full.wood, definition.tree.trunk.sides, top), `${style} ${seed}`).toBe(0);
        expect(folds(light.wood, lightDefinition(definition).tree.trunk.sides, top), `${style} ${seed} Light`).toBe(0);
      }
    }
  });

  it('is in a Baked Tree as it is in the living one', async () => {
    const definition = await oak('stylized', { sweep: 1 }, { sweep: 1, sweeps: 3 });
    const plain = await oak('stylized', {});
    /** The wood's lowest and highest x, y and z. */
    const extent = (positions: ArrayLike<number>) =>
      [0, 1, 2].flatMap((axis) => {
        const values = Array.from(positions).filter((_, i) => i % 3 === axis);
        return [Math.min(...values), Math.max(...values)];
      });
    const baked = bakePlant(createPlant(definition, { seed: 7 })).getObjectByName('wood') as Mesh;
    const found = extent(baked.geometry.getAttribute('position').array);
    const living = extent(generatePlant(definition, 7).wood.positions);
    found.forEach((value, i) => expect(value).toBeCloseTo(living[i]!, 3));
    expect(Math.max(...extent(generatePlant(plain, 7).wood.positions).map((value, i) => Math.abs(value - living[i]!)))).toBeGreaterThan(0.1);
  });

  it('works on the branch levels of a Shrub', async () => {
    const lilac = parseDefinition(applyStyle('stylized', await loadSpecies('lilac')));
    if (lilac.habit !== 'shrub') throw new Error('lilac is a Shrub');
    const swept = parseDefinition({ ...lilac, shrub: { ...lilac.shrub, branches: lilac.shrub.branches.map((b) => ({ ...b, sweep: 1 })) } });
    const branch = (d: typeof lilac) => generatePlant(d, 7).skeleton.branches.find((b) => b.level === 1)!;
    expect(branch(swept as typeof lilac).points.length).toBeGreaterThan(branch(lilac).points.length);
  });

  it('is checked: 0..1, and 1 to 4 Sweeps', async () => {
    const plain = await oak('low-poly', {});
    for (const [field, value] of [['sweep', 1.1], ['sweeps', 0], ['sweeps', 5], ['sweeps', 1.5]] as const) {
      expect(() => parseDefinition({ ...plain, tree: { ...plain.tree, trunk: { ...plain.tree.trunk, [field]: value } } })).toThrow(`tree.trunk.${field}`);
    }
  });
});
