// Crown Outline (`tree.crownOutline`, ADR 0043): branch lengths fitted to one shape for the whole crown.
import { describe, expect, it } from 'vitest';
import { DEFAULT_CROWN_OUTLINE, DefinitionError, extendDefinition, hashPlantData, parseDefinition, type TreeDefinition } from '../src/index';
import { generatePlant } from '../src/generator';
import { oak, walnut } from '../src/species';
import { sampleTrack } from '../src/season/profile';
import lowPoly from '../src/styles/low-poly';

/** The oak without the Crown Outline it has of its own. */
const plain = parseDefinition(lowPoly.apply({ ...oak, crownOutline: undefined })) as TreeDefinition;
const OUTLINE = { ...DEFAULT_CROWN_OUTLINE, height: 8, radius: 4 };
const outlined = (strength = 1) => extendDefinition(plain, { tree: { crownOutline: { ...OUTLINE, strength } } }) as TreeDefinition;
const grow = (definition: TreeDefinition, seed: number) => generatePlant(definition, seed);

/** Per last twig: how far its tip is from the axis, as a share of the outline's radius at that height (1 = on it). */
function shares(definition: TreeDefinition, seed: number, outline = OUTLINE): number[] {
  const { branches } = grow(definition, seed).skeleton;
  const trunk = branches[0]!.points;
  let stem = 0;
  for (let i = 1; i < trunk.length; i++) stem += Math.hypot(...trunk[i]!.position.map((v, k) => v - trunk[i - 1]!.position[k]!));
  const stature = stem / definition.tree.trunk.length;
  return branches
    .filter((b) => b.level === definition.tree.branches.length)
    .map((b) => {
      const [x, y, z] = b.points.at(-1)!.position;
      return Math.hypot(x, z) / Math.max(outline.radius * stature * sampleTrack(outline.profile, y / (outline.height * stature)), 1e-6);
    });
}

describe('Crown Outline', () => {
  it('ends the twigs on the outline: none far outside, most near it', () => {
    for (const seed of [1, 7, 42]) {
      const fitted = shares(outlined(), seed);
      const near = (all: number[]) => all.filter((s) => s > 0.7 && s < 1.05).length / all.length;
      expect(near(fitted), `Seed ${seed}`).toBeGreaterThan(0.5);
      expect(near(fitted), `Seed ${seed}`).toBeGreaterThan(near(shares(plain, seed)));
    }
  });

  it('changes lengths only: the same branches, in the same directions, and as many triangles', () => {
    const [a, b] = [grow(plain, 3), grow(outlined(), 3)];
    expect(b.skeleton.branches.map((x) => x.path)).toEqual(a.skeleton.branches.map((x) => x.path));
    expect(b.skeleton.branches.filter((x) => x.level === 1).map((x) => x.direction)).toEqual(a.skeleton.branches.filter((x) => x.level === 1).map((x) => x.direction));
    expect(b.wood.indices.length).toBe(a.wood.indices.length);
    expect(b.leaves.indices.length).toBe(a.leaves.indices.length);
  });

  it('does nothing at strength 0, and is deterministic', () => {
    expect(grow(outlined(0), 5).wood.positions).toEqual(grow(plain, 5).wood.positions);
    expect(hashPlantData(grow(outlined(), 5))).toBe(hashPlantData(grow(outlined(), 5)));
  });

  it('takes the default for fields left out, and validates', () => {
    const filled = extendDefinition(plain, { tree: { crownOutline: { height: 9 } } }) as TreeDefinition;
    expect(filled.tree.crownOutline).toEqual({ ...DEFAULT_CROWN_OUTLINE, height: 9 });
    for (const bad of [{ height: 0 }, { radius: -1 }, { strength: 2 }, { profile: [] }]) {
      expect(() => extendDefinition(plain, { tree: { crownOutline: bad } })).toThrow(DefinitionError);
    }
  });

  it('scales with a Target Height', () => {
    const half = lowPoly.apply(walnut, undefined, { targetHeight: { scale: 0.5 } });
    expect(half.tree.crownOutline!.height).toBeCloseTo(walnut.crownOutline!.height / 2);
    expect(half.tree.crownOutline!.radius).toBeCloseTo(walnut.crownOutline!.radius / 2);
    expect(half.tree.crownOutline!.profile).toEqual(walnut.crownOutline!.profile);
  });
});
