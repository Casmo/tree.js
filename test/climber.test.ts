import { describe, expect, it } from 'vitest';
import { BoxGeometry, BufferAttribute, BufferGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, Vector3, PerspectiveCamera, Scene, WebGPURenderer, WGSLNodeBuilder, type Node, type NodeMaterial } from 'three/webgpu';
import { MeshBVH } from 'three-mesh-bvh';
import { createPlant, createTree, hashPlantData, Wind, type ClimberDefinitionInput, type ClimberSkeleton, type GeometryBuffers, type Plant } from '../src/index';
import { growPositions, rideGrowPositions } from '../src/growth';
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
      // Each Style calibrates its own leaf look per metre: bigger shapes come fewer per metre (ADR 0028).
      expect(perMetre, name).toBeGreaterThan(0.8 / definition.climber.leafSpacing);
      expect(perMetre, name).toBeLessThan(1.1 / definition.climber.leafSpacing);
      expect(nodesOf(plant).filter((n) => n.normal).length / nodesOf(plant).length).toBeGreaterThan(0.8);
    }
  });
});

describe('Virginia Creeper and Boston Ivy', () => {
  const parthenocissus = { 'virginia-creeper': virginiaCreeper, 'boston-ivy': bostonIvy };

  it('ship next to Common Ivy as Clingers', () => {
    expect(speciesNames('climber')).toEqual(['boston-ivy', 'chinese-wisteria', 'clematis-montana', 'climbing-rose', 'common-ivy', 'virginia-creeper']);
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

describe('a Climber Riding a host Tree', () => {
  // A short trunk, so the ivy reaches the branches.
  const treeDefinition = { schemaVersion: 4, habit: 'tree', tree: { trunk: { length: 1.5, radius: 0.3 } } } as const;
  /** A Tree whose trunk surface is about 0.15 m behind the Climber's Rooting Point (the origin). */
  const hostTree = (extra: object = {}) => {
    const tree = createTree({ ...treeDefinition, ...extra });
    tree.position.set(0, 0, -0.45);
    return tree;
  };
  const tree = hostTree();
  const plant = createPlant(ivy, { seed: 11, host: { objects: [tree] } });
  const { wood, leaves } = plant.data;
  const rides = (buffers: GeometryBuffers) => attribute(buffers, 'aHostGrowth', 2);

  it('clings only to wood, never to leaves, Fruit or Flowers', () => {
    const dressed = hostTree({ fruit: { type: 'round', count: 3 }, flowers: { type: 'cup', count: 3 } });
    expect(dressed.fruit.geometry.getAttribute('position').count).toBeGreaterThan(0);
    expect(dressed.flowers.geometry.getAttribute('position').count).toBeGreaterThan(0);
    // Routed exactly as over a plain mesh of the Tree's wood alone.
    const woodOnly = new Mesh(dressed.wood.geometry, new MeshBasicMaterial());
    woodOnly.position.copy(dressed.position);
    const onDressed = createPlant(ivy, { seed: 11, host: { objects: [dressed] } });
    const onWood = createPlant(ivy, { seed: 11, host: { objects: [woodOnly] } });
    expect(skeletonOf(onDressed).groundCover).toBe(false);
    expect(skeletonOf(onDressed).strands).toEqual(skeletonOf(onWood).strands);
    expect(hashPlantData(onDressed.data)).toBe(hashPlantData(plant.data));
  });

  it('copies the Host Tree’s Wind and Growth where it clings', () => {
    const riding = rides(wood).filter((r) => r === 1).length;
    expect(riding / rides(wood).length).toBeGreaterThan(0.8);
    expect(rides(leaves).filter((r) => r === 1).length / rides(leaves).length).toBeGreaterThan(0.8);
    const trunkHeight = tree.data.windHeight;
    const trunkSway = attribute(wood, 'aHostWind', 0);
    const phaseY = attribute(wood, 'aHostPhase', 1);
    const start = attribute(wood, 'aHostGrowth', 0);
    const end = attribute(wood, 'aHostGrowth', 1);
    const treeEnds = new Set(attribute(tree.data.wood, 'aGrowth', 1));
    let high = 0;
    rides(wood).forEach((r, v) => {
      if (r !== 1) return;
      // The Tree's trunk sway grows with the square of the height, here read at the clinging point in the Tree's space.
      const h = Math.min(Math.max(phaseY[v]! / trunkHeight, 0), 1);
      expect(trunkSway[v]!).toBeCloseTo(h * h, 1);
      if (phaseY[v]! > 1) high++;
      // Its Growth window is one of the Tree's branches'.
      expect(treeEnds.has(end[v]!)).toBe(true);
      expect(start[v]!).toBeLessThanOrEqual(end[v]!);
    });
    expect(high).toBeGreaterThan(0);
    // Clinging parts have no sway of their own: they ride the Tree.
    const own = attribute(wood, 'aWind', 1);
    const free = nodesOf(plant).some((n) => !n.normal);
    if (!free) expect(own.every((w) => w === 0)).toBe(true);
  });

  it('carries its Flowers and berries on the Tree too', async () => {
    const tall = createTree({ ...treeDefinition, tree: { trunk: { length: 6, radius: 0.4 } } });
    tall.position.set(0, 0, -0.55);
    const flowering = createPlant((await loadStyle('realistic')).apply(commonIvy), { seed: 3, host: { objects: [tall] } });
    for (const part of [flowering.data.flowers, flowering.data.fruit]) {
      expect(part.positions.length).toBeGreaterThan(0);
      expect(rides(part).filter((r) => r === 1).length / rides(part).length).toBeGreaterThan(0.5);
    }
  });

  it('rides only the Tree, not a wall next to it, and a Climber riding nothing has no ride attributes', () => {
    expect(Object.keys(createPlant(ivy, { seed: 11, host: { objects: [wall()] } }).data.wood.attributes)).not.toContain('aHostWind');
    const near = createTree({ ...treeDefinition, tree: { trunk: { length: 4, radius: 0.3 } } });
    near.position.set(1.2, 0, 0.4);
    const mixed = createPlant({ ...ivy, climber: { reach: [5, 6] } }, { seed: 12, host: { objects: [wall(), near] } });
    const flags = rides(mixed.data.wood);
    const z = attribute(mixed.data.wood, 'aOrigin', 2);
    // On the wall's face (far from the trunk) nothing rides.
    flags.forEach((r, v) => {
      if (Math.abs(z[v]! - FACE) < 0.03 && Math.abs(attribute(mixed.data.wood, 'aOrigin', 0)[v]! - 1.2) > 0.6) expect(r).toBe(0);
    });
    expect(flags.some((r) => r === 0)).toBe(true);
  });

  it('grows with its branch: at any Host Growth its clinging parts stay on the Tree’s grown wood', () => {
    const base = tree.position.toArray();
    // The Tree's wood grown to Growth g, as a surface to measure against (in the Climber's space).
    const grownTree = (g: number) => {
      const geometry = new BufferGeometry();
      const positions = growPositions(tree.data.wood, g);
      for (let i = 0; i < positions.length; i += 3) for (let k = 0; k < 3; k++) positions[i + k]! += base[k]!;
      geometry.setAttribute('position', new BufferAttribute(positions, 3));
      geometry.setIndex(new BufferAttribute(tree.data.wood.indices, 1));
      return new MeshBVH(geometry);
    };
    const flags = rides(wood);
    const distance = (bvh: MeshBVH, p: ArrayLike<number>, v: number) => bvh.closestPointToPoint(new Vector3(p[v * 3]!, p[v * 3 + 1]!, p[v * 3 + 2]!))!.distance;
    const full = grownTree(1);
    const own = growPositions(wood, 1, { plantScale: false });
    let clinging = 0;
    for (const g of [0.2, 0.5, 0.8]) {
      const bvh = grownTree(g);
      const ridden = rideGrowPositions(wood, own, g, base);
      const naive: number[] = [];
      flags.forEach((r, v) => {
        // The vertices that lie on the Tree's wood as routed (Curtains hang off it).
        const routed = distance(full, own, v);
        if (r !== 1 || routed > 0.05) return;
        clinging++;
        // About as far off the grown wood as it was routed off the full-grown wood (its tube's side may gain a
        // little where a thinner branch curves away under it).
        expect(distance(bvh, ridden, v), `vertex ${v} at Host Growth ${g}`).toBeLessThan(routed + 0.02);
        naive.push(distance(bvh, own, v));
      });
      // Without riding, the full-grown ivy would float far off a young Tree.
      expect(Math.max(...naive)).toBeGreaterThan(0.2);
    }
    expect(clinging).toBeGreaterThan(flags.length / 2);
    // At Host Growth 1 the Climber is exactly as routed.
    expect(rideGrowPositions(wood, wood.positions, 1, base)).toEqual(wood.positions);
  });
});

/** The vertex shader (WGSL) three builds for `mesh`, without a GPU (as in growth.test.ts). */
function vertexShader(mesh: Mesh): string {
  const canvas = { style: {}, width: 1, height: 1, addEventListener() {}, removeEventListener() {}, getContext: () => null };
  const renderer = new WebGPURenderer({ canvas: canvas as unknown as HTMLCanvasElement });
  (renderer as unknown as { _bindings?: unknown })._bindings = undefined;
  (renderer.backend as unknown as { device: unknown }).device = { limits: { maxUniformBufferBindingSize: 65536 } };
  renderer.hasFeature = () => false;
  const builder = new (WGSLNodeBuilder as unknown as new (object: Mesh, renderer: WebGPURenderer) => { scene: Scene; camera: PerspectiveCamera; build(): void; vertexShader: string })(mesh, renderer);
  builder.scene = new Scene();
  builder.camera = new PerspectiveCamera();
  builder.build();
  return builder.vertexShader;
}

describe('a riding Climber as a Plant', () => {
  const tree = createTree({ schemaVersion: 4, habit: 'tree', tree: { trunk: { length: 1.5, radius: 0.3 } } });
  tree.position.set(0, 0, -0.45);
  /** Every node a material's vertex position (or colour) graph is built from. */
  const graph = (node: unknown) => {
    const nodes = new Set<unknown>();
    (node as Node).traverse((n) => nodes.add(n));
    return nodes;
  };

  it('knows the Tree it Rides; a Climber on a wall rides none', () => {
    expect(createPlant(ivy, { seed: 1, host: { objects: [tree] } }).hostTree).toBe(tree);
    expect(createPlant(ivy, { seed: 1, host: { objects: [wall()] } }).hostTree).toBeNull();
    // With per-Strand Detail Levels too.
    expect(createPlant(ivy, { seed: 1, host: { objects: [tree] }, lod: {} }).hostTree).toBe(tree);
    expect(tree.hostTree).toBeNull();
  });

  it('sways with the Host Tree’s Wind Response and phase, and grows with the Tree’s Growth on the GPU', () => {
    const plant = createPlant(ivy, { seed: 1, host: { objects: [tree] } });
    for (const mesh of [plant.wood, plant.leaves]) {
      const nodes = graph((mesh.material as NodeMaterial).positionNode);
      expect(nodes.has(tree.windResponse.uniforms.phase)).toBe(true);
      expect(nodes.has(tree.windResponse.uniforms.height)).toBe(true);
      expect(nodes.has(tree.growthUniform)).toBe(true);
    }
    expect(plant.wind).toBe(tree.wind);
    // The shaders build, reading what the Climber copied from the Tree; a Climber on a wall reads none of it.
    for (const mesh of [plant.wood, plant.leaves]) expect(vertexShader(mesh as Mesh)).toContain('aHostWind');
    expect(vertexShader(createPlant(ivy, { seed: 1, host: { objects: [wall()] } }).wood as Mesh)).not.toContain('aHost');
    // With Wind Bursts on, the Tree's burst push reaches the ivy too.
    const wind = new Wind();
    const windy = createTree({ schemaVersion: 4, habit: 'tree', tree: { trunk: { length: 1.5, radius: 0.3 } } }, { wind });
    windy.position.copy(tree.position);
    const rider = createPlant(ivy, { seed: 1, host: { objects: [windy] } });
    wind.burst({ x: 0, z: 0 });
    expect(vertexShader(rider.wood as Mesh)).toContain('aHostWind');
  });

  it('caps its Growth by the Host Tree’s, and a Host Growth change never re-routes it', () => {
    const plant = createPlant(ivy, { seed: 1, host: { objects: [tree] } });
    const { data } = plant;
    const hash = hashPlantData(data);
    tree.growth = 0.3;
    expect(plant.growth).toBe(1);
    expect(plant.effectiveGrowth).toBe(0.3);
    plant.growth = 0.2;
    expect(plant.effectiveGrowth).toBe(0.2);
    expect(plant.data).toBe(data);
    expect(hashPlantData(plant.data)).toBe(hash);
    tree.growth = 1;
    expect(plant.effectiveGrowth).toBe(0.2);
  });

  it('follows the Host Tree’s Season unless overridden', () => {
    const plant = createPlant(ivy, { seed: 1, host: { objects: [tree] } });
    expect(plant.followHostSeason).toBe(true);
    expect(graph(plant.leaves.material.colorNode).has(tree.seasonUniform)).toBe(true);
    tree.season = 0.4;
    expect(plant.season).toBe(0.4);
    // Overridden by the app: at createPlant, or by setting it.
    const directed = createPlant(ivy, { seed: 1, host: { objects: [tree] }, season: 0.7 });
    expect(directed.followHostSeason).toBe(false);
    expect(directed.season).toBe(0.7);
    plant.season = 0.9;
    tree.season = 0.1;
    expect(plant.season).toBe(0.9);
    expect(plant.followHostSeason).toBe(false);
    plant.followHostSeason = true;
    expect(plant.season).toBe(0.1);
    tree.season = 0;
  });
});
