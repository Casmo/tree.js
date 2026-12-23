// Every Style draws every Habit (ADR 0028): a shared look plus per-Habit detail. Shrub Stems take the first
// branch-level detail, a Climber one Strand entry (Side Strands a step coarser), Twist where cling allows,
// Host-hugging Leaf Masses in the painted Styles, Fantasy colours on every Habit, and each Style's own way with
// each Flower Type and the pod / seedhead Fruit Types.
import { describe, expect, it } from 'vitest';
import { BoxGeometry, Mesh, MeshBasicMaterial } from 'three/webgpu';
import { createPlant, hashPlantData, type ClimberDefinition, type ClimberSkeleton, type FlowerType, type PlantDefinition, type ShrubDefinition } from '../../src/index';
import type { StrandWood } from '../../src/generator';
import { buildClimberSkeleton } from '../../src/generator/climber';
import { climberLeafMasses } from '../../src/generator/leaf-masses';
import { twistStrand } from '../../src/generator/strand-twist';
import { hostContext } from '../../src/host/surface';
import { SPECIES_BY_NAME, commonIvy, hydrangea, speciesNames } from '../../src/species';
import { loadStyle, STYLE_NAMES } from '../../src/styles/registry';
import { WHIMSICAL } from '../../src/styles/whimsical/recipe';
import { ENCHANTED } from '../../src/styles/enchanted/recipe';
import type { StyleName } from '../../src/styles/names';

/** A 4 m wide wall, 1.8 m high and 50 cm thick, its front face (z = FACE, facing +z) 12.5 cm behind the Rooting Point. */
function wall(): Mesh {
  const mesh = new Mesh(new BoxGeometry(4, 1.8, 0.5), new MeshBasicMaterial());
  mesh.position.set(0, 0.9, -0.375);
  mesh.updateMatrixWorld(true);
  return mesh;
}
const FACE = -0.125;
const host = () => ({ objects: [wall()] });
const apply = async (name: StyleName, species: Parameters<Awaited<ReturnType<typeof loadStyle>>['apply']>[0]) => (await loadStyle(name)).apply(species) as PlantDefinition;
/** A Climber's skeleton and the wood its builder sweeps, on the wall. */
const built = (definition: ClimberDefinition, seed = 1) => {
  const { skeleton, wood } = buildClimberSkeleton(definition, seed, hostContext(host()));
  return { skeleton: skeleton as ClimberSkeleton, wood };
};
const strandsOf = (wood: readonly unknown[]) => wood.filter((part): part is StrandWood => 'strand' in (part as object) && !(part as StrandWood).strand.id.endsWith('/hook'));

describe('every shipped Species, of every Habit, in every Style', () => {
  for (const id of speciesNames()) {
    it(`${id} applies and generates in all seven Styles, the same per Seed`, async () => {
      const species = SPECIES_BY_NAME[id];
      for (const name of STYLE_NAMES) {
        const definition = await apply(name, species);
        expect(definition.habit, name).toBe(species.habit);
        const options = definition.habit === 'climber' ? { host: host() } : {};
        const plant = createPlant(definition, { seed: 1, ...options });
        expect(plant.data.wood.positions.length, name).toBeGreaterThan(0);
        expect(plant.data.leaves.positions.length, name).toBeGreaterThan(0);
        expect(hashPlantData(createPlant(definition, { seed: 1, ...(definition.habit === 'climber' ? { host: host() } : {}) }).data), name).toBe(hashPlantData(plant.data));
      }
    });
  }
});

describe('a Climber has one Strand entry per Style', () => {
  it('each Style sets the Strand sides and Sections per metre', async () => {
    const detail = await Promise.all(STYLE_NAMES.map(async (name) => {
      const { climber } = (await apply(name, commonIvy)) as ClimberDefinition;
      return [climber.sides, climber.sections];
    }));
    expect(Object.fromEntries(STYLE_NAMES.map((name, i) => [name, detail[i]]))).toEqual({
      'low-poly': [3, 4],
      stylized: [4, 8],
      realistic: [5, 20],
      painterly: [4, 8],
      whimsical: [4, 8],
      enchanted: [4, 10],
      'stylized-painterly': [4, 8],
    });
  });

  it('draws Side Strands one step coarser: a face fewer (at least 3) and half the Sections per metre', async () => {
    const definition = (await apply('stylized', commonIvy)) as ClimberDefinition;
    const strands = strandsOf(built(definition).wood);
    for (const part of strands) {
      const leader = part.strand.level === 0;
      expect(part.sides).toBe(leader ? 4 : 3);
      const { nodes } = part.strand;
      const length = nodes[nodes.length - 1]!.distance - nodes[0]!.distance;
      if (length < 1) continue;
      const sections = (part.rings ?? nodes.map((_, i) => i)).length - 1;
      // About Sections per metre × length (rings fall on routing nodes, 5 cm apart).
      expect(sections / length).toBeGreaterThan((leader ? 8 : 4) * 0.7);
      expect(sections / length).toBeLessThanOrEqual((leader ? 8 : 4) * 1.5 + 1 / length);
    }
  });

  it('keeps the routing: the skeleton\'s Strands are routed the same in every Style', async () => {
    const [low, real] = [await apply('low-poly', commonIvy), await apply('realistic', commonIvy)] as ClimberDefinition[];
    expect(built(low!).skeleton.strands.length).toBe(built(real!).skeleton.strands.length);
  });

  it('draws a Shrub\'s Stems with the first branch-level detail', async () => {
    for (const name of STYLE_NAMES) {
      const shrub = (await apply(name, hydrangea)) as ShrubDefinition;
      const tree = await apply(name, SPECIES_BY_NAME.oak);
      if (tree.habit !== 'tree') throw new Error('oak is a Tree');
      expect([shrub.shrub.stems.sides, shrub.shrub.stems.sections], name).toEqual([tree.tree.branches[0]!.sides, tree.tree.branches[0]!.sections]);
    }
  });
});

describe('a Species\' own Twist (its natural curves)', () => {
  const twistOf = (definition: PlantDefinition) => {
    const parts = definition.habit === 'tree' ? [definition.tree.trunk, ...definition.tree.branches]
      : definition.habit === 'shrub' ? [definition.shrub.stems, ...definition.shrub.branches] : [];
    return parts.map((part) => part.twist ?? 0);
  };

  it('Realistic draws it as the Species gives it, on a Tree and a Shrub', async () => {
    for (const name of ['realistic'] as const) {
      for (const id of ['olive', 'oak', 'spruce', 'hydrangea'] as const) {
        const species = SPECIES_BY_NAME[id];
        const parts = species.habit === 'tree' ? [species.trunk, ...species.branches] : species.habit === 'shrub' ? [species.stems, ...species.branches] : [];
        expect(twistOf(await apply(name, species))).toEqual(parts.map((part) => part.twist ?? 0));
        expect(twistOf(await apply(name, species))[0]).toBeGreaterThan(0);
      }
    }
  });

  it('Low-poly, Stylized and Painterly draw a Species straight: none of its Twist fields are kept', async () => {
    for (const name of ['low-poly', 'stylized', 'painterly'] as const) {
      for (const id of ['olive', 'juniper', 'oak', 'hydrangea'] as const) {
        const definition = await apply(name, SPECIES_BY_NAME[id]);
        const parts = definition.habit === 'tree' ? [definition.tree.trunk, ...definition.tree.branches] : definition.habit === 'shrub' ? [definition.shrub.stems, ...definition.shrub.branches] : [];
        for (const part of parts) expect(Object.keys(part).filter((key) => /twist|spin/i.test(key))).toEqual([]);
      }
    }
  });

  it('Low-poly, Stylized and Painterly halve the droop of twigs they draw in one Section; the others keep it (ADR 0044)', async () => {
    const gravityOf = (definition: PlantDefinition) => (definition.habit === 'tree' ? definition.tree.branches.map((level) => level.gravity) : []);
    // Spruce droops on both levels: its boughs have more Sections in these Styles, its twigs one.
    const [boughs, twigs] = SPECIES_BY_NAME.spruce.branches.map((level) => level.gravity!);
    expect(twigs).toBeLessThan(0);
    for (const name of ['low-poly', 'stylized', 'painterly'] as const) expect(gravityOf(await apply(name, SPECIES_BY_NAME.spruce))).toEqual([boughs, twigs! / 2]);
    expect(gravityOf(await apply('realistic', SPECIES_BY_NAME.spruce))).toEqual([boughs, twigs]);
    // Twigs that reach up are left as they are.
    const reaching = { ...SPECIES_BY_NAME.spruce, branches: SPECIES_BY_NAME.spruce.branches.map((level) => ({ ...level, gravity: 0.2 })) };
    expect(gravityOf(await apply('stylized', reaching))).toEqual([0.2, 0.2]);
  });

  it('re-styling brings the Species\' own droop back, and applying a Style twice does not halve it twice', async () => {
    const gravityOf = (definition: PlantDefinition) => (definition.habit === 'tree' ? definition.tree.branches.map((level) => level.gravity) : []);
    const own = SPECIES_BY_NAME.spruce.branches.map((level) => level.gravity);
    const drawn = await apply('stylized', SPECIES_BY_NAME.spruce);
    const [stylized, realistic] = [await loadStyle('stylized'), await loadStyle('realistic')];
    expect(gravityOf(realistic.apply(drawn))).toEqual(own);
    expect(gravityOf(stylized.apply(drawn))).toEqual(gravityOf(drawn));
    expect(gravityOf(stylized.apply(realistic.apply(drawn)))).toEqual(gravityOf(drawn));
    // More droop than a Style gives, set by hand, stays valid.
    const heavy = stylized.apply(drawn, { tree: { branches: [{ gravity: -1 }, { gravity: -1 }] } } as never);
    expect(gravityOf(realistic.apply(heavy))[1]).toBe(-1);
  });

  it('olive and juniper are the gnarled ones: more Twist on the trunk than any other Species', () => {
    const trunkTwist = (id: string) => {
      const species = SPECIES_BY_NAME[id as keyof typeof SPECIES_BY_NAME];
      return species.habit === 'tree' ? species.trunk.twist ?? 0 : species.habit === 'shrub' ? species.stems.twist ?? 0 : 0;
    };
    const others = speciesNames().filter((id) => id !== 'olive' && id !== 'juniper').map(trunkTwist);
    expect(Math.min(trunkTwist('olive'), trunkTwist('juniper'))).toBeGreaterThan(Math.max(...others));
  });
});

describe('Twist on Climbers: cling wins (ADR 0028)', () => {
  it('only the Fantasy Styles and Stylized Painterly twist a Climber\'s Strands', async () => {
    for (const name of STYLE_NAMES) {
      const { climber } = (await apply(name, commonIvy)) as ClimberDefinition;
      const twisted = ['whimsical', 'enchanted', 'stylized-painterly'].includes(name);
      expect((climber.twist ?? 0) > 0, name).toBe(twisted);
    }
    expect(((await apply('whimsical', commonIvy)) as ClimberDefinition).climber).toMatchObject({ twistStyle: 'corkscrew', twist: WHIMSICAL.twist.broadleaf.strand.twist });
    expect(((await apply('enchanted', commonIvy)) as ClimberDefinition).climber).toMatchObject({ twistStyle: 'snake', twist: ENCHANTED.twist.broadleaf.strand.twist });
  });

  for (const name of ['whimsical', 'enchanted', 'stylized-painterly'] as const) {
    it(`${name}: clinging parts stay on the Host, free parts twist away from their course`, async () => {
      const ivy = (await apply(name, { ...commonIvy, climber: { ...commonIvy.climber, reach: [5, 6] as [number, number] } })) as ClimberDefinition;
      const { skeleton, wood } = built(ivy);
      let freeMoved = 0;
      let free = 0;
      for (const part of strandsOf(wood)) {
        const routed = skeleton.strands.find((s) => s.id === part.strand.id)!;
        part.strand.nodes.forEach((node, i) => {
          const before = routed.nodes[i]!;
          const offset = node.position.map((c, k) => c - before.position[k]!);
          if (before.normal) {
            // Never off the surface: no offset along the Host normal (a Snake may wander along it).
            const off = offset[0]! * before.normal[0] + offset[1]! * before.normal[1] + offset[2]! * before.normal[2];
            expect(Math.abs(off)).toBeLessThan(1e-9);
            if (ivy.climber.twistStyle === 'corkscrew') expect(Math.hypot(...offset)).toBe(0);
          } else if (before.free > 0.3) {
            free++;
            if (Math.hypot(...offset) > 0.005) freeMoved++;
          }
        });
      }
      expect(free).toBeGreaterThan(0);
      expect(freeMoved / free).toBeGreaterThan(0.6);
    });
  }

  it('an Enchanted Snake wanders sideways along the wall: clinging nodes move, and stay on the face', async () => {
    const ivy = (await apply('enchanted', commonIvy)) as ClimberDefinition;
    const { skeleton, wood } = built(ivy);
    const onFace = strandsOf(wood).flatMap((part) => part.strand.nodes.filter((_, i) => skeleton.strands.find((s) => s.id === part.strand.id)!.nodes[i]!.normal?.[2] === 1));
    expect(onFace.length).toBeGreaterThan(20);
    for (const node of onFace) expect(node.position[2]).toBeCloseTo(skeleton.strands[0]!.nodes.find((n) => n.normal?.[2] === 1)!.position[2], 6);
    const moved = strandsOf(wood).some((part) => part.strand.nodes.some((node, i) => node.position[0] !== skeleton.strands.find((s) => s.id === part.strand.id)!.nodes[i]!.position[0]));
    expect(moved).toBe(true);
  });

  it('without Twist a Strand is drawn as routed; the Twist draws from its own stream (the same per Seed)', () => {
    const strand = { id: '0', parent: null, level: 0, nodes: [0, 1, 2, 3].map((k) => ({ position: [0, k * 0.05, 0] as [number, number, number], heading: [0, 1, 0] as [number, number, number], normal: null, distance: k * 0.05, free: k * 0.05, released: true, state: 0 })) };
    expect(twistStrand(strand, {}, 1).strand).toBe(strand);
    const settings = { twist: 0.8, twists: 2, twistStyle: 'corkscrew' as const };
    expect(twistStrand(strand, settings, 1)).toEqual(twistStrand(strand, settings, 1));
  });
});

describe('Painterly Leaf Masses on a Climber hug the Host (ADR 0028)', () => {
  it('clinging leaves make flattened cushions on the surface, free leaves narrow drooping masses', () => {
    const out: [number, number, number] = [0, 0, 1];
    const points: [number, number, number][] = [];
    const cling: ([number, number, number] | null)[] = [];
    for (let i = 0; i < 48; i++) {
      points.push([(i % 8) * 0.06, Math.floor(i / 8) * 0.06, 0]);
      cling.push(out);
    }
    for (let i = 0; i < 24; i++) {
      points.push([1 + (i % 2) * 0.03, -i * 0.05, 0.2]);
      cling.push(null);
    }
    const { masses, assign } = climberLeafMasses(points, cling, 0.02);
    const cushions = masses.filter((m) => m.axes);
    const hanging = masses.filter((m) => !m.axes);
    expect(cushions.length).toBe(2);
    expect(hanging.length).toBe(1);
    for (const cushion of cushions) {
      expect(cushion.axes![1]).toEqual(out);
      expect(cushion.radii[1]).toBeLessThan(cushion.radii[0] / 2);
      expect(cushion.radii[1]).toBeLessThan(cushion.radii[2] / 2);
      expect(cushion.centre[2]).toBeGreaterThan(0); // out of the Host, not in it
    }
    expect(hanging[0]!.droop).toBe(true);
    expect(hanging[0]!.radii[1]).toBeGreaterThan(hanging[0]!.radii[0]);
    expect(hanging[0]!.radii[1]).toBeGreaterThan(hanging[0]!.radii[2]);
    // Clinging and free leaves never share a mass.
    for (let i = 0; i < points.length; i++) expect(!!masses[assign[i]!]!.axes).toBe(cling[i] !== null);
  });

  for (const name of ['painterly', 'stylized-painterly'] as const) {
    it(`${name}: the cards on the wall are lit as cushions, their normals bent out from the Host`, async () => {
      const ivy = await apply(name, commonIvy);
      expect(ivy.leaves.shape).toBe('mass');
      const { leaves } = createPlant(ivy, { seed: 1, host: host() }).data;
      const mass = leaves.attributes.aMass!.array;
      let onWall = 0;
      let out = 0;
      for (let v = 0; v < leaves.positions.length / 3; v++) {
        const [y, z] = [leaves.positions[v * 3 + 1]!, leaves.positions[v * 3 + 2]!];
        if (y < 0.2 || y > 1.6 || Math.abs(z - FACE) > 0.15) continue;
        onWall++;
        if (mass[v * 3 + 2]! > 0.5) out++;
      }
      expect(onWall).toBeGreaterThan(100);
      expect(out / onWall).toBeGreaterThan(0.8);
    });
  }
});

describe('a Style\'s shared look on every Habit', () => {
  it('a Fantasy Style writes its bark colour, Leaf Palettes and (Enchanted) Inner Glow onto Climbers and Shrubs', async () => {
    for (const species of [commonIvy, hydrangea]) {
      const whimsical = await apply('whimsical', species);
      expect(whimsical.materials.bark.color).toBe(WHIMSICAL.barkColor);
      expect(whimsical.season.leafPalettes?.length).toBeGreaterThan(1);
      expect(whimsical.materials.innerGlow).toBeUndefined();
      const enchanted = await apply('enchanted', species);
      expect(enchanted.materials.bark.color).toBe(ENCHANTED.barkColor);
      expect(enchanted.materials.innerGlow).toEqual(ENCHANTED.innerGlow);
    }
  });

  it('each Style draws each Flower Type its own way: low-poly all coarse, the painted and toon Styles their many-flowered Types', async () => {
    const coarse = async (name: StyleName, type: FlowerType) =>
      (await apply(name, { ...SPECIES_BY_NAME.cherry, flowers: { ...SPECIES_BY_NAME.cherry.flowers!, type } })).flowers!.coarse === true;
    for (const type of ['blossom', 'cup', 'umbel', 'raceme', 'spike', 'head'] as const) {
      const many = type === 'raceme' || type === 'spike' || type === 'head';
      expect(await coarse('low-poly', type), type).toBe(true);
      expect(await coarse('realistic', type), type).toBe(false);
      expect(await coarse('enchanted', type), type).toBe(false);
      for (const name of ['stylized', 'painterly', 'whimsical', 'stylized-painterly'] as const) expect(await coarse(name, type), `${name} ${type}`).toBe(many);
    }
    // Re-styling drops a coarse look the new Style does not use.
    expect((await loadStyle('realistic')).apply(await apply('low-poly', SPECIES_BY_NAME.cherry)).flowers!.coarse).toBeUndefined();
  });

  it('coarse Flowers have fewer triangles than full ones', async () => {
    const cherry = SPECIES_BY_NAME.cherry;
    const [low, real] = [await apply('low-poly', cherry), await apply('realistic', cherry)];
    const perFlower = (definition: PlantDefinition) => {
      const { flowers, skeleton } = createPlant({ ...definition, materials: (real as PlantDefinition).materials } as PlantDefinition, { seed: 1 }).data;
      return flowers.indices.length / skeleton.flowers.length;
    };
    expect(perFlower(low!)).toBeLessThan(perFlower(real!));
  });

  it('each Style decides on the pod and seedhead: the painted Styles and Whimsical simplify the seedhead to a lumpy ball', async () => {
    const sides = async (name: StyleName, id: 'chinese-wisteria' | 'clematis-montana') => (await apply(name, SPECIES_BY_NAME[id])).fruit!.sides;
    for (const name of ['painterly', 'whimsical', 'stylized-painterly', 'low-poly'] as const) expect(await sides(name, 'clematis-montana'), name).toBeLessThanOrEqual(5);
    for (const name of ['stylized', 'realistic', 'enchanted'] as const) expect(await sides(name, 'clematis-montana'), name).toBeGreaterThan(5);
    for (const name of STYLE_NAMES) expect(await sides(name, 'chinese-wisteria'), name).toBe(name === 'low-poly' ? 4 : (await apply(name, SPECIES_BY_NAME.apple)).fruit!.sides);
  });

  it('each Style counts a Climber\'s leaves per metre its own way, and re-styling gives the Species\' leaf back', async () => {
    const realistic = (await apply('realistic', commonIvy)) as ClimberDefinition;
    const lowPoly = (await apply('low-poly', commonIvy)) as ClimberDefinition;
    // Its leaf look scales the Species' real leaf and its spacing (a clump or a spray card stands for a few leaves).
    expect(lowPoly.leaves.size).toBeGreaterThan(commonIvy.foliage.size);
    expect(lowPoly.climber.leafSpacing).toBeGreaterThan(commonIvy.climber.leafSpacing);
    expect(lowPoly.climber.leafSpacing).not.toBe(realistic.climber.leafSpacing);
    const restyled = (await loadStyle('realistic')).apply(lowPoly);
    expect(restyled.leaves.size).toBeCloseTo(realistic.leaves.size, 9);
    expect(restyled.climber.leafSpacing).toBeCloseTo(realistic.climber.leafSpacing, 9);
  });

  it('puffs and clumps sit half sunk against the Host: about half of each clinging puff is behind its Strand', async () => {
    const ivy = await apply('stylized', commonIvy);
    const { leaves } = createPlant(ivy, { seed: 1, host: host() }).data;
    let behind = 0;
    let total = 0;
    for (let v = 0; v < leaves.positions.length / 3; v++) {
      const [y, z] = [leaves.positions[v * 3 + 1]!, leaves.positions[v * 3 + 2]!];
      if (y < 0.3 || y > 1.5) continue;
      total++;
      if (z < FACE + 0.01) behind++;
    }
    expect(behind / total).toBeGreaterThan(0.25);
    expect(behind / total).toBeLessThan(0.65);
  });
});

describe('Target Height on Climbers and Shrubs', () => {
  it('scales a Climber\'s Reach and Strand thickness (and its Twist per metre inversely)', async () => {
    const style = await loadStyle('whimsical');
    const full = style.apply(commonIvy);
    const half = style.apply(commonIvy, undefined, { targetHeight: { scale: 0.5 } });
    expect(half.climber.reach).toEqual(full.climber.reach.map((r) => r * 0.5));
    expect(half.climber.radius).toBeCloseTo(full.climber.radius * 0.5, 12);
    expect(half.climber.twists).toBeCloseTo(full.climber.twists! * 2, 12);
  });

  it('a height range scales a Shrub or a Climber by the lowest Tree\'s factor: a Shrub is never drawn taller than it is', async () => {
    const style = await loadStyle('realistic');
    const range = { targetHeight: [2, 4] as const };
    const juniper = style.apply(SPECIES_BY_NAME.juniper);
    const factor = style.apply(SPECIES_BY_NAME.juniper, undefined, range).tree.trunk.length / juniper.tree.trunk.length;
    expect(factor).toBeLessThan(1);
    const shrub = style.apply(hydrangea, undefined, range);
    expect(shrub.shrub.stems.length / style.apply(hydrangea).shrub.stems.length).toBeCloseTo(factor, 1);
    const ivy = style.apply(commonIvy, undefined, range);
    expect(ivy.climber.reach[1] / commonIvy.climber.reach[1]).toBeCloseTo(factor, 1);
  });
});
