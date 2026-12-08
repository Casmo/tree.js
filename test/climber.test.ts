import { describe, expect, it } from 'vitest';
import { BoxGeometry, BufferGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial } from 'three/webgpu';
import { createPlant, createTree, hashPlantData, type ClimberDefinitionInput, type ClimberSkeleton, type GeometryBuffers, type Plant } from '../src/index';
import { growPositions } from '../src/growth';
import { bostonIvy, commonIvy, parseSpecies, speciesNames, virginiaCreeper } from '../src/species';
import { evaluateSeason } from '../src/season/profile';
import { loadStyle, STYLE_NAMES } from '../src/styles/registry';

const ivy: ClimberDefinitionInput = { schemaVersion: 4, habit: 'climber', climber: {} };

/** A 4 m wide wall, 3 m high above the ground and 50 cm thick, whose front face is 12.5 cm behind the Rooting Point. */
function wall(height = 3.5): Mesh {
  const mesh = new Mesh(new BoxGeometry(4, height, 0.5), new MeshBasicMaterial());
  mesh.position.set(0, height / 2 - 0.5, -0.375);
  return mesh;
}
const WALL_TOP = 3;
const FACE = -0.125;

const skeletonOf = (plant: Plant) => plant.data.skeleton as ClimberSkeleton;
const nodesOf = (plant: Plant) => skeletonOf(plant).strands.flatMap((s) => s.nodes);
/** Per-vertex values of one attribute of a mesh's buffers. */
const attribute = (buffers: GeometryBuffers, name: string, component: number) => {
  const { array, itemSize } = buffers.attributes[name]!;
  return Array.from({ length: array.length / itemSize }, (_, v) => array[v * itemSize + component]!);
};

describe('a Climber on a plain Host', () => {
  it('clings to a wall mesh, the same for the same Seed and Host and different across Seeds', () => {
    const host = { objects: [wall()] };
    const a = createPlant(ivy, { seed: 1, host });
    const b = createPlant(ivy, { seed: 1, host: { objects: [wall()] } });
    const c = createPlant(ivy, { seed: 2, host });
    expect(hashPlantData(a.data)).toBe(hashPlantData(b.data));
    expect(hashPlantData(a.data)).not.toBe(hashPlantData(c.data));
    const skeleton = skeletonOf(a);
    expect(skeleton.habit).toBe('climber');
    expect(skeleton.groundCover).toBe(false);
    const nodes = nodesOf(a);
    const clinging = nodes.filter((n) => n.normal !== null);
    // Most of it lies on the wall's front face, facing out (+z).
    expect(clinging.length / nodes.length).toBeGreaterThan(0.8);
    const onFace = clinging.filter((n) => Math.abs(n.position[2] - FACE) < 0.05 && n.normal![2] > 0.9);
    expect(onFace.length).toBeGreaterThan(clinging.length / 2);
    // It climbs: the Leaders reach up the wall, and it has leaves.
    expect(Math.max(...nodes.map((n) => n.position[1]))).toBeGreaterThan(1.5);
    expect(a.data.leaves.positions.length).toBeGreaterThan(0);
    expect(a.data.wood.positions.length).toBeGreaterThan(0);
  });

  it('roots at its own position, settled on the nearest Host surface', () => {
    const plant = createPlant(ivy, { seed: 3, host: { objects: [wall()] } });
    const [x, y, z] = skeletonOf(plant).rootingPoint;
    expect([x, y]).toEqual([expect.closeTo(0, 6), expect.closeTo(0, 6)]);
    expect(z).toBeGreaterThan(FACE);
    expect(z).toBeLessThan(FACE + 0.05);
  });

  it('hangs Curtains only past edges and overhangs, and Curtains sway more than clinging parts', () => {
    // Out of Reach of any edge: it only clings.
    const tall = createPlant(ivy, { seed: 4, host: { objects: [wall(20)] }, reach: 2.5 });
    expect(nodesOf(tall).every((n) => n.normal !== null)).toBe(true);

    // Over a 3 m wall: some Strands let go past the top or the sides, never on the open face.
    const plant = createPlant({ ...ivy, climber: { reach: [5, 6] } }, { seed: 4, host: { objects: [wall()] } });
    let curtains = 0;
    for (const strand of skeletonOf(plant).strands) {
      strand.nodes.forEach((node, i) => {
        const before = strand.nodes[i - 1];
        if (node.normal || !before?.normal) return;
        curtains++;
        const [x, y] = before.position;
        expect(y > WALL_TOP - 0.15 || Math.abs(x) > 2 - 0.15, `let go at ${before.position}`).toBe(true);
      });
    }
    expect(curtains).toBeGreaterThan(0);

    // Clinging parts ride the Host (no trunk sway, no branch sway); free parts sway.
    const { wood } = plant.data;
    const trunk = attribute(wood, 'aWind', 0);
    const branch = attribute(wood, 'aWind', 1);
    expect(trunk.every((w) => w === 0)).toBe(true);
    const low = branch.filter((_, v) => wood.positions[v * 3 + 1]! < 1);
    expect(low.every((w) => w === 0)).toBe(true);
    expect(Math.max(...branch)).toBeGreaterThan(0.3);
    expect(plant.windResponse.uniforms.height.value).toBeGreaterThan(0);
  });

  it('is shortened by a Reach limit and never alters its Host', () => {
    const host = wall();
    const before = snapshot(host);
    const full = createPlant(ivy, { seed: 5, host: { objects: [host] } });
    const limited = createPlant(ivy, { seed: 5, host: { objects: [host] }, reach: 1 });
    expect(snapshot(host)).toEqual(before);
    expect(skeletonOf(limited).reach).toBe(1);
    expect(Math.max(...nodesOf(limited).map((n) => n.distance))).toBeLessThanOrEqual(1 + 1e-9);
    expect(skeletonOf(full).reach).toBeGreaterThanOrEqual(3);
    expect(nodesOf(limited).length).toBeLessThan(nodesOf(full).length / 2);
    // A limit above the Seed's Reach changes nothing.
    expect(hashPlantData(createPlant(ivy, { seed: 5, host: { objects: [host] }, reach: 50 }).data)).toBe(hashPlantData(full.data));
    expect(() => createPlant(ivy, { reach: 0 })).toThrow(RangeError);
  });

  it('climbs an invisible proxy mesh, a group, an instance and a tree.js Plant’s wood', () => {
    const visible = createPlant(ivy, { seed: 6, host: { objects: [wall()] } });
    const proxy = wall();
    proxy.visible = false;
    const group = new Group();
    group.add(proxy);
    expect(hashPlantData(createPlant(ivy, { seed: 6, host: { objects: [group] } }).data)).toBe(hashPlantData(visible.data));

    const instanced = new InstancedMesh(new BoxGeometry(4, 3.5, 0.5), new MeshBasicMaterial(), 1);
    instanced.setMatrixAt(0, new Matrix4().makeTranslation(0, 1.25, -0.375));
    expect(hashPlantData(createPlant(ivy, { seed: 6, host: { objects: [instanced] } }).data)).toBe(hashPlantData(visible.data));

    // A Tree: only its wood is climbed, never its leaves.
    const tree = createTree({ schemaVersion: 4, habit: 'tree', tree: { trunk: { length: 4, radius: 0.3 } } });
    tree.position.set(0, 0, -0.4);
    const onTree = createPlant(ivy, { seed: 6, host: { objects: [tree] } });
    expect(skeletonOf(onTree).groundCover).toBe(false);
    const leafless = createTree({ schemaVersion: 4, habit: 'tree', tree: { trunk: { length: 4, radius: 0.3 } }, leaves: { count: 0 } });
    leafless.position.set(0, 0, -0.4);
    expect(hashPlantData(createPlant(ivy, { seed: 6, host: { objects: [leafless] } }).data)).toBe(hashPlantData(onTree.data));
  });

  it('ignores other Climbers as a Host (no ivy on ivy)', () => {
    const other = createPlant(ivy, { seed: 7, host: { objects: [wall()] } });
    const alone = createPlant(ivy, { seed: 8 });
    expect(hashPlantData(createPlant(ivy, { seed: 8, host: { objects: [other] } }).data)).toBe(hashPlantData(alone.data));
  });

  it('spreads as ground cover without a Host instead of throwing', () => {
    for (const host of [undefined, { objects: [] }, { objects: [new Group()] }]) {
      const plant = createPlant(ivy, { seed: 9, host });
      const skeleton = skeletonOf(plant);
      expect(skeleton.groundCover).toBe(true);
      const nodes = nodesOf(plant);
      expect(nodes.length).toBeGreaterThan(50);
      for (const node of nodes) {
        expect(node.position[1]).toBeCloseTo(0.0144, 3);
        expect(node.normal).toEqual([0, 1, 0]);
      }
      // It spreads out across the ground, not up.
      expect(Math.max(...nodes.map((n) => Math.hypot(n.position[0], n.position[2])))).toBeGreaterThan(1);
    }
  });
});

describe('Climber Flowers and Fruit', () => {
  const flowering: ClimberDefinitionInput = {
    ...ivy,
    climber: { adultFrom: 0.5 },
    flowers: { type: 'umbel', count: 4, size: 0.04, sizeVariation: 0.1, floweringGrowth: 0.7 },
    fruit: { type: 'berry', count: 3, size: 0.01, sizeVariation: 0.1, hang: 0.3 },
  };
  const plant = createPlant(flowering, { seed: 11, host: { objects: [wall()] } });
  const skeleton = skeletonOf(plant);
  const adult = 0.5 * skeleton.reach;
  /** Distance from the Rooting Point of the Strand node nearest to a point on Strand `id`. */
  const distanceAt = (id: string, p: readonly number[]) => {
    const strand = skeleton.strands.find((s) => s.id === id)!;
    let best = strand.nodes[0]!;
    for (const n of strand.nodes) if (Math.hypot(...n.position.map((c, k) => c - p[k]!)) < Math.hypot(...best.position.map((c, k) => c - p[k]!))) best = n;
    return best.distance;
  };

  it('sits only on the adult part of its Strands, the far part past the juvenile/adult split', () => {
    expect(skeleton.flowers.length).toBeGreaterThan(10);
    expect(skeleton.fruit.length).toBeGreaterThan(10);
    for (const part of [...skeleton.flowers, ...skeleton.fruit]) expect(distanceAt(part.branch, part.position)).toBeGreaterThanOrEqual(adult - 0.06);
    // Counted per metre of adult Strand.
    const adultLength = skeleton.strands.reduce((sum, s) => sum + Math.max(s.nodes[s.nodes.length - 1]!.distance - Math.max(s.nodes[0]!.distance, adult), 0), 0);
    expect(skeleton.flowers.length / adultLength).toBeGreaterThan(4 * 0.7);
    expect(skeleton.flowers.length / adultLength).toBeLessThan(4 * 1.3);
    expect(plant.data.flowers.positions.length).toBeGreaterThan(0);
    expect(plant.data.fruit.positions.length).toBeGreaterThan(0);
  });

  it('faces out from the Host where it clings and never grows before its Flowering Growth', () => {
    for (const flower of skeleton.flowers) {
      const strand = skeleton.strands.find((s) => s.id === flower.branch)!;
      const clinging = strand.nodes.every((n) => n.normal && n.normal[2] > 0.9);
      if (clinging) expect(flower.direction[2]).toBeGreaterThan(0);
    }
    const start = attribute(plant.data.flowers, 'aGrowth', 0);
    expect(Math.min(...start)).toBeGreaterThanOrEqual(0.7);
    expect(Math.min(...attribute(plant.data.fruit, 'aGrowth', 0))).toBeGreaterThanOrEqual(0.7);
  });

  it('adds Flowers and Fruit without moving its Strands or leaves', () => {
    const plain = createPlant({ ...ivy, climber: { adultFrom: 0.5 } }, { seed: 11, host: { objects: [wall()] } });
    expect(plain.data.wood.positions).toEqual(plant.data.wood.positions);
    expect(plain.data.leaves.positions).toEqual(plant.data.leaves.positions);
    expect(plain.data.flowers.positions.length).toBe(0);
  });
});

describe('Common Ivy', () => {
  it('ships as an evergreen clinging Climber Species', () => {
    expect(speciesNames('climber')).toContain('common-ivy');
    expect(parseSpecies(commonIvy)).toEqual(commonIvy);
    expect(commonIvy.climber.climbs).toBe('cling');
    const coverage = commonIvy.season.leafCoverage;
    expect(coverage.every((k) => k.value === 1)).toBe(true);
  });

  it('flowers in umbels from September to November and bears black round berries from November to spring', () => {
    expect(commonIvy.flowers?.type).toBe('umbel');
    expect(commonIvy.fruit?.type).toBe('round');
    const at = (month: number) => evaluateSeason(commonIvy.season, month / 12);
    // Months from March (0): September 6, October 7, November 8, December 9, February 11, May 2, July 4.
    expect(at(7).flowers).toBe(1);
    for (const month of [0, 2, 4, 5, 9, 11]) expect(at(month).flowers, `month ${month}`).toBe(0);
    for (const month of [9.5, 10, 11, 0, 1]) expect(at(month).fruit, `month ${month}`).toBeGreaterThan(0.9);
    for (const month of [4, 5, 6, 7]) expect(at(month).fruit, `month ${month}`).toBe(0);
    // Ripe berries are near black.
    for (const month of [10, 0]) expect(Math.max(...at(month).fruitColor)).toBeLessThan(0.05);
  });

  it('carries its Flowers and berries on adult Strands only', async () => {
    const definition = (await loadStyle('realistic')).apply(commonIvy);
    const plant = createPlant(definition, { seed: 3, host: { objects: [wall()] } });
    const skeleton = skeletonOf(plant);
    expect(skeleton.flowers.length).toBeGreaterThan(0);
    expect(skeleton.fruit.length).toBeGreaterThan(0);
    const adult = commonIvy.climber.adultFrom * skeleton.reach;
    for (const part of [...skeleton.flowers, ...skeleton.fruit]) {
      const strand = skeleton.strands.find((s) => s.id === part.branch)!;
      const nearest = strand.nodes.reduce((best, n) => (Math.hypot(...n.position.map((c, k) => c - part.position[k]!)) < Math.hypot(...best.position.map((c, k) => c - part.position[k]!)) ? n : best));
      expect(nearest.distance).toBeGreaterThanOrEqual(adult - 0.06);
    }
  });

  it('keeps its Flowers and Fruit per Strand at a Target Height: their counts per metre scale with its lengths', async () => {
    const style = await loadStyle('realistic');
    const full = style.apply(commonIvy);
    const half = style.apply(commonIvy, undefined, { targetHeight: { scale: 0.5 } });
    expect(half.flowers!.count).toBeCloseTo(full.flowers!.count * 2, 9);
    expect(half.fruit!.count).toBeCloseTo(full.fruit!.count * 2, 9);
    expect(half.flowers!.size).toBeCloseTo(full.flowers!.size / 2, 9);
  });

  it('is drawn by every Style as a Climber that clings, with leaves counted per metre', async () => {
    for (const name of STYLE_NAMES) {
      const style = await loadStyle(name);
      const definition = style.apply(commonIvy);
      expect(definition.habit).toBe('climber');
      expect(definition.climber.reach).toEqual(commonIvy.climber.reach);
      const plant = createPlant(definition, { seed: 1, host: { objects: [wall()] } });
      const skeleton = skeletonOf(plant);
      const length = skeleton.strands.reduce((sum, s) => sum + s.nodes[s.nodes.length - 1]!.distance - s.nodes[0]!.distance, 0);
      const perMetre = skeleton.leaves.length / length;
      expect(perMetre, name).toBeGreaterThan(0.8 / commonIvy.climber.leafSpacing);
      expect(perMetre, name).toBeLessThan(1.1 / commonIvy.climber.leafSpacing);
      expect(nodesOf(plant).filter((n) => n.normal).length / nodesOf(plant).length).toBeGreaterThan(0.8);
    }
  });
});

describe('Virginia Creeper and Boston Ivy', () => {
  const parthenocissus = { 'virginia-creeper': virginiaCreeper, 'boston-ivy': bostonIvy };

  it('ship next to Common Ivy as Clingers', () => {
    expect(speciesNames('climber')).toEqual(expect.arrayContaining(['boston-ivy', 'common-ivy', 'virginia-creeper']));
    expect(virginiaCreeper.scientificName).toBe('Parthenocissus quinquefolia');
    expect(bostonIvy.scientificName).toBe('Parthenocissus tricuspidata');
  });

  for (const [id, species] of Object.entries(parthenocissus)) {
    describe(id, () => {
      it('validates and clings to a wall, the same for the same Seed and different across Seeds', async () => {
        expect(parseSpecies(species)).toEqual(species);
        expect(species.climber.climbs).toBe('cling');
        for (const name of STYLE_NAMES) {
          const definition = (await loadStyle(name)).apply(species);
          const a = createPlant(definition, { seed: 1, host: { objects: [wall()] } });
          const nodes = nodesOf(a);
          expect(nodes.filter((n) => n.normal).length / nodes.length, name).toBeGreaterThan(0.8);
          expect(Math.max(...nodes.map((n) => n.position[1])), name).toBeGreaterThan(1.5);
          expect(hashPlantData(createPlant(definition, { seed: 1, host: { objects: [wall()] } }).data), name).toBe(hashPlantData(a.data));
          expect(hashPlantData(createPlant(definition, { seed: 2, host: { objects: [wall()] } }).data), name).not.toBe(hashPlantData(a.data));
        }
      });

      it('turns red in autumn and drops its leaves for winter', () => {
        const at = (month: number) => evaluateSeason(species.season, month / 12);
        // Months from March (0): June to August 3..5 green and in full leaf, October 7 red, December 9 bare.
        for (const month of [3, 4, 5]) {
          const [r, g] = at(month).leafColor;
          expect(g, `month ${month}`).toBeGreaterThan(r);
          expect(at(month).leafCoverage).toBe(1);
        }
        const [r, g, b] = at(7).leafColor;
        expect(r).toBeGreaterThan(3 * g);
        expect(r).toBeGreaterThan(b);
        for (const month of [9, 10, 11]) expect(at(month).leafCoverage, `month ${month}`).toBe(0);
      });

      it('bears blue-black berries on its adult Strands from late summer, seen after leaf fall', async () => {
        expect(species.fruit?.type).toBe('round');
        const at = (month: number) => evaluateSeason(species.season, month / 12);
        expect(at(2).fruit).toBe(0);
        expect(at(6).fruit).toBe(1);
        expect(at(8.5).fruit).toBe(1);
        const [r, g, b] = at(8.5).fruitColor;
        expect(b).toBeGreaterThan(r);
        expect(Math.max(r, g, b)).toBeLessThan(0.08);
        const plant = createPlant((await loadStyle('realistic')).apply(species), { seed: 4, host: { objects: [wall()] } });
        const skeleton = skeletonOf(plant);
        expect(skeleton.fruit.length).toBeGreaterThan(0);
        const adult = species.climber.adultFrom * skeleton.reach;
        for (const fruit of skeleton.fruit) {
          const strand = skeleton.strands.find((s) => s.id === fruit.branch)!;
          const nearest = strand.nodes.reduce((best, n) => (Math.hypot(...n.position.map((c, k) => c - fruit.position[k]!)) < Math.hypot(...best.position.map((c, k) => c - fruit.position[k]!)) ? n : best));
          expect(nearest.distance).toBeGreaterThanOrEqual(adult - 0.06);
        }
      });
    });
  }
});

describe('Climber Growth and Season', () => {
  const plant = createPlant(ivy, { seed: 10, host: { objects: [wall()] } });
  const { wood, leaves } = plant.data;
  const lag = plant.definition.habit === 'climber' ? plant.definition.climber.leaderLag : 0;

  it('grows its Leaders first and its Side Strands Leader Lag later', () => {
    const level = attribute(wood, 'aLevel', 0);
    const start = attribute(wood, 'aGrowth', 0);
    const leaderStarts = start.filter((_, v) => level[v] === 0);
    const sideStarts = start.filter((_, v) => level[v] === 1);
    expect(sideStarts.length).toBeGreaterThan(0);
    expect(Math.min(...leaderStarts)).toBe(0);
    expect(Math.min(...sideStarts)).toBeGreaterThanOrEqual(lag);
    // Before Leader Lag the Leaders are partly out and every Side Strand is still a point on its Leader.
    const g = lag * 0.9;
    const end = attribute(wood, 'aGrowth', 1);
    expect(level.some((l, v) => l === 0 && end[v]! <= g)).toBe(true);
    expect(level.some((l, v) => l === 0 && start[v]! > g)).toBe(true);
    const grown = growPositions(wood, g, { plantScale: false });
    const origin = attribute(wood, 'aOrigin', 0);
    level.forEach((l, v) => {
      if (l === 1) expect(grown[v * 3]).toBeCloseTo(origin[v]!, 6);
    });
  });

  it('extends its tips along the Host as Growth rises, never lifting off it', () => {
    for (const growth of [0.2, 0.5, 0.8]) {
      const grown = growPositions(wood, growth, { plantScale: false });
      for (let v = 0; v < grown.length / 3; v++) {
        // Wood low on the wall stays on its face (z between the face and a few cm in front of it).
        if (wood.positions[v * 3 + 1]! < 1.5) expect(grown[v * 3 + 2]!).toBeGreaterThan(FACE - 1e-4);
        if (wood.positions[v * 3 + 1]! < 1.5) expect(grown[v * 3 + 2]!).toBeLessThan(FACE + 0.05);
      }
    }
    // Growth 1 is exactly the generated Climber.
    expect(growPositions(wood, 1, { plantScale: false })).toEqual(wood.positions);
    plant.growth = 0.3;
    expect(plant.growthUniform.value).toBe(0.3);
  });

  it('carries Season timing on its leaves and responds to Season', () => {
    const shift = attribute(leaves, 'aSeason', 0);
    const rank = attribute(leaves, 'aSeason', 1);
    expect(new Set(rank).size).toBeGreaterThan(10);
    expect(shift.every((s) => Math.abs(s) <= 0.05)).toBe(true);
    plant.season = 0.6;
    expect(plant.season).toBe(0.6);
  });
});

/** Everything about a Host object the Climber must never change. */
function snapshot(mesh: Mesh) {
  const geometry = mesh.geometry as BufferGeometry;
  return {
    matrix: [...mesh.matrix.elements],
    matrixWorld: [...mesh.matrixWorld.elements],
    position: mesh.position.toArray(),
    children: mesh.children.length,
    userData: JSON.stringify(mesh.userData),
    positions: Array.from(geometry.getAttribute('position').array),
    index: Array.from(geometry.index!.array),
    attributes: Object.keys(geometry.attributes),
    version: (geometry.getAttribute('position') as { version?: number }).version,
    boundsTree: (geometry as BufferGeometry & { boundsTree?: unknown }).boundsTree,
  };
}
