// The conifer Species (#37): what makes each of them that Species, checked through the Species subpath
// and the generated tree. The shared Species x Style harness (collection.test.ts) covers them as well.
import { describe, expect, it } from 'vitest';
import { parseDefinition, type TreeSpeciesDefinition, type PlantData, type TreeSkeleton } from '../../src/index';
import { generatePlant } from '../../src/generator';
import { SPECIES_NAMES, loadSpecies } from '../../src/species';
import { fruitTracks, hexToLinear, sampleTrack } from '../../src/season/profile';
import lowPoly from '../../src/styles/low-poly';

const CONIFERS = ['cedar', 'douglas-fir', 'hemlock', 'juniper', 'pine', 'redwood', 'sequoia', 'spruce'] as const;
const load = (id: (typeof CONIFERS)[number]) => loadSpecies(id as never) as Promise<TreeSpeciesDefinition>;
const grow = async (id: (typeof CONIFERS)[number], seed = 1) => generatePlant(parseDefinition(lowPoly.apply(await load(id))), seed);

/** Height of the tree and the widest horizontal reach of any branch point from the trunk axis. */
function extent(tree: PlantData<TreeSkeleton>) {
  const points = tree.skeleton.branches.flatMap((b) => b.points.map((p) => p.position));
  return {
    height: Math.max(...points.map((p) => p[1])),
    width: Math.max(...points.map((p) => Math.hypot(p[0], p[2]))),
  };
}

describe('the conifer Species', () => {
  it('are all in the collection, as conifers', async () => {
    for (const id of CONIFERS) {
      expect(SPECIES_NAMES).toContain(id);
      expect((await load(id)).form).toBe('conifer');
    }
  });

  it('bear cones (juniper: berries) that stay all year and turn from green to brown', async () => {
    for (const id of CONIFERS) {
      const species = await load(id);
      expect(species.fruit?.type, id).toBe(id === 'juniper' ? 'berry' : 'cone');
      const { fruit, fruitColor } = fruitTracks(species.season as never);
      for (let s = 0; s <= 1; s += 0.05) expect(sampleTrack(fruit, s), `${id} fruit at Season ${s}`).toBeGreaterThan(0.5);
      if (id === 'juniper') continue;
      const [r0, g0] = hexToLinear(fruitColor[0]!.value);
      const [r1, g1, b1] = hexToLinear(fruitColor[fruitColor.length - 1]!.value);
      expect(g0, `${id} young cone is green`).toBeGreaterThan(r0);
      expect(r1, `${id} ripe cone is brown`).toBeGreaterThan(g1);
      expect(g1).toBeGreaterThan(b1);
    }
  });

  it('cedar grows several Stems with scale leaves', async () => {
    const species = await load('cedar');
    expect(species.trunk.stems).toBeGreaterThan(1);
    expect(species.foliage.type).toBe('scale');
    expect((await grow('cedar')).skeleton.branches.filter((b) => b.level === 0)).toHaveLength(species.trunk.stems!);
  });

  it('juniper is a bonsai: scale leaves on one trunk in one long curve, about halfway back, under limbs that wind', async () => {
    const species = await load('juniper');
    expect(species.foliage.type).toBe('scale');
    expect(species.branches[0]!.sweeps).toBeGreaterThan(1);
    for (const seed of [1, 7, 42]) {
      const stems = (await grow('juniper', seed)).skeleton.branches.filter((b) => b.level === 0);
      expect(stems).toHaveLength(1);
      const points = stems[0]!.points.map((p) => p.position);
      const top = points[points.length - 1]!;
      // Where the trunk is furthest out from above its foot, and how much of that way it has come back at its top.
      const [x, , z] = points.reduce((a, b) => (Math.hypot(b[0], b[2]) > Math.hypot(a[0], a[2]) ? b : a));
      const out = Math.hypot(x, z);
      expect(out / top[1], `Seed ${seed}`).toBeGreaterThan(0.4);
      const back = 1 - (top[0] * x + top[2] * z) / out ** 2;
      expect(back, `Seed ${seed}`).toBeGreaterThan(0.35);
      expect(back, `Seed ${seed}`).toBeLessThan(0.65);
    }
  });

  it('hemlock has a nodding leader, pine a bare lower trunk and plated bark, redwood fibrous bark', async () => {
    expect((await load('hemlock')).trunk.gravity).toBeLessThan(0);
    const pine = await load('pine');
    expect(pine.bark.type).toBe('plated');
    expect(pine.branches[0]!.start).toBeGreaterThanOrEqual(0.5);
    expect((await load('redwood')).bark.type).toBe('fibrous');
  });

  it('redwood is a very tall narrow column; sequoia a massive trunk under a broader crown', async () => {
    for (const seed of [1, 7, 42]) {
      const redwood = extent(await grow('redwood', seed));
      const sequoia = extent(await grow('sequoia', seed));
      expect(redwood.height).toBeGreaterThan(sequoia.height);
      expect(redwood.height / redwood.width).toBeGreaterThan(1.5 * (sequoia.height / sequoia.width));
    }
    expect((await load('sequoia')).trunk.radius).toBeGreaterThan(1.5 * (await load('redwood')).trunk.radius);
  });
});
