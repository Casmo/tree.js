import { describe, expect, it } from 'vitest';
import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshBasicMaterial, type Object3D } from 'three/webgpu';
import { evaluateSeason } from '../src/season/profile';
import { chineseWisteria, clematisMontana, parseSpecies, speciesNames } from '../src/species';
import { loadStyle, STYLE_NAMES } from '../src/styles/registry';
import { createPlant, DEFAULT_TWINING, hashPlantData, parseDefinition, type ClimberDefinitionInput, type ClimberSkeleton, type Plant, type StrandNode } from '../src/index';

const twiner: ClimberDefinitionInput = { schemaVersion: 4, habit: 'climber', climber: { climbs: 'twine' } };
/** A wisteria-like stem Twiner. */
const wisteria: ClimberDefinitionInput = {
  schemaVersion: 4,
  habit: 'climber',
  climber: { climbs: 'twine', twining: { type: 'stem', hand: 'anticlockwise', pitch: 0.3, maxSupport: 0.2 }, reach: [4, 5], leaders: 2, radius: 0.015, hang: 0.75 },
};
/** A clematis-like leaf-stalk Twiner. */
const clematis: ClimberDefinitionInput = {
  schemaVersion: 4,
  habit: 'climber',
  climber: { climbs: 'twine', twining: { type: 'leafStalk', hand: 'anticlockwise', pitch: 0.6, maxSupport: 0.03 }, reach: [3, 4], leaders: 4, radius: 0.005, hang: 0.3 },
};

const material = new MeshBasicMaterial();
/** A 4 m wide, 3 m high, 50 cm thick wall standing on the ground, its front face 20 cm behind the Rooting Point. */
function wall(): Mesh {
  const mesh = new Mesh(new BoxGeometry(4, 3, 0.5), material);
  mesh.position.set(0, 1.5, -0.45);
  return mesh;
}
/** An upright round post of `diameter` metres and `height`, standing on the ground 15 cm behind the Rooting Point. */
function post(diameter: number, height = 3): Mesh {
  const mesh = new Mesh(new CylinderGeometry(diameter / 2, diameter / 2, height, 16), material);
  mesh.position.set(0, height / 2, -0.15);
  return mesh;
}
/** A level 3 mm wire, 3 m long, `height` above the ground and 12 cm behind the Rooting Point. */
function wire(height: number): Mesh {
  const mesh = new Mesh(new CylinderGeometry(0.0015, 0.0015, 3, 8), material);
  mesh.rotation.z = Math.PI / 2;
  mesh.position.set(0, height, -0.12);
  return mesh;
}
/** The Trellis Demo Host (ADR 0037): 2 × 1 cm slats on 30 cm centres, 5 cm off a wall, plus 3 mm wires. */
function trellis(): Object3D {
  const group = new Group();
  group.add(wall());
  const z = -0.2 + 0.05 + 0.005;
  for (let x = -1.2; x <= 1.21; x += 0.3) {
    const slat = new Mesh(new BoxGeometry(0.02, 2.6, 0.01), material);
    slat.position.set(x, 1.4, z);
    group.add(slat);
  }
  for (let y = 0.3; y <= 2.71; y += 0.3) {
    const slat = new Mesh(new BoxGeometry(2.6, 0.02, 0.01), material);
    slat.position.set(0, y, z - 0.01);
    group.add(slat);
    const line = new Mesh(new CylinderGeometry(0.0015, 0.0015, 2.6, 6), material);
    line.rotation.z = Math.PI / 2;
    line.position.set(0, y + 0.15, z + 0.01);
    group.add(line);
  }
  return group;
}

const skeletonOf = (plant: Plant) => plant.data.skeleton as ClimberSkeleton;
const nodesOf = (plant: Plant) => skeletonOf(plant).strands.flatMap((s) => s.nodes);
const twined = (node: StrandNode) => !!node.twining?.support;
/**
 * How a run of twined nodes winds round an upright axis through (x, z), seen from above: the sum of the turns
 * (positive = anticlockwise, the right-hand turn about +y).
 */
function turnsAbout(nodes: StrandNode[], [x, z]: [number, number]): number {
  let angle = 0;
  for (let i = 1; i < nodes.length; i++) {
    if (!twined(nodes[i]!) || !twined(nodes[i - 1]!)) continue;
    const a = [nodes[i - 1]!.position[0] - x, nodes[i - 1]!.position[2] - z];
    const b = [nodes[i]!.position[0] - x, nodes[i]!.position[2] - z];
    angle += Math.atan2(a[1]! * b[0]! - a[0]! * b[1]!, a[0]! * b[0]! + a[1]! * b[1]!);
  }
  return angle / (Math.PI * 2);
}

describe('a Twiner Definition', () => {
  it('takes Twining Type, Twining Hand, Pitch and Max Support, defaulted for a Twiner', () => {
    const definition = parseDefinition(twiner);
    expect(definition.climber.climbs).toBe('twine');
    expect(definition.climber.twining).toEqual(DEFAULT_TWINING);
    const given = parseDefinition({ ...twiner, climber: { climbs: 'twine', twining: { type: 'leafStalk', hand: 'clockwise', pitch: 0.5, maxSupport: 0.03 } } });
    expect(given.climber.twining).toEqual({ type: 'leafStalk', hand: 'clockwise', pitch: 0.5, maxSupport: 0.03 });
    expect(parseDefinition({ ...twiner, climber: { climbs: 'twine', twining: { pitch: 0.2 } } }).climber.twining).toEqual({ ...DEFAULT_TWINING, pitch: 0.2 });
  });

  it('has Twining fields for Twiners only', () => {
    expect(parseDefinition({ schemaVersion: 4, habit: 'climber', climber: {} }).climber.twining).toBeUndefined();
    expect(() => parseDefinition({ schemaVersion: 4, habit: 'climber', climber: { climbs: 'cling', twining: { pitch: 0.3 } } })).toThrow(
      /climber\.twining is for Twiners only/,
    );
    expect(() => parseDefinition({ ...twiner, climber: { climbs: 'twine', twining: { type: 'tendril' } } })).toThrow(/climber\.twining\.type must be one of "stem", "leafStalk"/);
    expect(() => parseDefinition({ ...twiner, climber: { climbs: 'twine', twining: { hand: 'left' } } })).toThrow(/climber\.twining\.hand/);
    expect(() => parseDefinition({ ...twiner, climber: { climbs: 'twine', twining: { pitch: 0 } } })).toThrow(/climber\.twining\.pitch must be a number > 0/);
    expect(() => parseDefinition({ ...twiner, climber: { climbs: 'twine', twining: { maxSupport: -1 } } })).toThrow(/climber\.twining\.maxSupport/);
  });
});

describe('a Twiner with no Support in Reach', () => {
  it('leans up a short free length, flops over and sprawls, and never climbs a bare wall', () => {
    for (const definition of [wisteria, clematis]) {
      const plant = createPlant(definition, { seed: 1, host: { objects: [wall()] } });
      const nodes = nodesOf(plant);
      expect(nodes.some(twined)).toBe(false);
      // It leans up a little, but never climbs the 3 m wall.
      const top = Math.max(...nodes.map((n) => n.position[1]));
      expect(top).toBeGreaterThan(0.25);
      expect(top).toBeLessThan(1.3);
      // It flops over and sprawls on the ground, still growing on to its Reach.
      const lying = nodes.filter((n) => n.normal && n.normal[1] > 0.9 && n.position[1] < 0.05);
      expect(lying.length).toBeGreaterThan(nodes.length / 5);
      expect(Math.max(...nodes.map((n) => n.distance))).toBeGreaterThan(skeletonOf(plant).reach - 0.1);
      // It is never held on the wall (no tying in): nothing rests against its face.
      expect(nodes.filter((n) => n.normal && n.normal[2] > 0.9)).toEqual([]);
    }
  });

  it('sprawls the same way with no Host at all, the same per Seed', () => {
    const a = createPlant(wisteria, { seed: 2 });
    expect(nodesOf(a).some(twined)).toBe(false);
    expect(Math.max(...nodesOf(a).map((n) => n.position[1]))).toBeLessThan(1.3);
    expect(hashPlantData(createPlant(wisteria, { seed: 2 }).data)).toBe(hashPlantData(a.data));
    expect(hashPlantData(createPlant(wisteria, { seed: 3 }).data)).not.toBe(hashPlantData(a.data));
  });
});

describe('a stem Twiner on a Support', () => {
  it('winds anticlockwise (seen from above) up a post thinner than its Max Support, clockwise by the other Twining Hand', () => {
    const plant = createPlant(wisteria, { seed: 1, host: { objects: [post(0.08)] } });
    const leaders = skeletonOf(plant).strands.filter((s) => s.level === 0);
    for (const leader of leaders) {
      const held = leader.nodes.filter(twined);
      expect(held.length).toBeGreaterThan(20);
      // Wound round the post, close to its surface, and up it: about one turn per Pitch.
      for (const node of held) expect(Math.hypot(node.position[0], node.position[2] + 0.15)).toBeLessThan(0.04 + 0.04);
      const rise = Math.max(...held.map((n) => n.position[1])) - Math.min(...held.map((n) => n.position[1]));
      expect(rise).toBeGreaterThan(1.5);
      const turns = turnsAbout(leader.nodes, [0, -0.15]);
      expect(turns).toBeGreaterThan((rise / 0.3) * 0.8);
      expect(turns).toBeLessThan((rise / 0.3) * 1.2);
    }
    const clockwise = createPlant({ ...wisteria, climber: { ...wisteria.climber, twining: { hand: 'clockwise' } } }, { seed: 1, host: { objects: [post(0.08)] } });
    for (const leader of skeletonOf(clockwise).strands.filter((s) => s.level === 0)) expect(turnsAbout(leader.nodes, [0, -0.15])).toBeLessThan(-2);
  });

  it('does not twine a post thicker than its Max Support: it flops beside it', () => {
    const plant = createPlant(wisteria, { seed: 1, host: { objects: [post(0.3)] } });
    expect(nodesOf(plant).some(twined)).toBe(false);
    expect(Math.max(...nodesOf(plant).map((n) => n.position[1]))).toBeLessThan(1.3);
  });

  it('flops over as Curtains past the top of its Support', () => {
    const plant = createPlant(wisteria, { seed: 1, host: { objects: [post(0.08, 1.5)] } });
    const leader = skeletonOf(plant).strands[0]!;
    const last = leader.nodes.map(twined).lastIndexOf(true);
    expect(leader.nodes[last]!.position[1]).toBeGreaterThan(1.4);
    const after = leader.nodes.slice(last + 1);
    expect(after.length).toBeGreaterThan(3);
    expect(after.every((n) => n.released && !twined(n))).toBe(true);
    expect(Math.min(...after.map((n) => n.position[1]))).toBeLessThan(1.3);
  });
});

describe('a leaf-stalk Twiner on a Support', () => {
  it('runs along a wire and hooks it with curled leaf stalks', () => {
    const plant = createPlant(clematis, { seed: 1, host: { objects: [wire(0.35)] } });
    const skeleton = skeletonOf(plant);
    const held = nodesOf(plant).filter(twined);
    expect(held.length).toBeGreaterThan(30);
    // Along the wire, right by it, without winding round it.
    for (const node of held) {
      expect(Math.hypot(node.position[1] - 0.35, node.position[2] + 0.12)).toBeLessThan(0.0015 + 0.02);
      expect(Math.abs(node.twining!.support!.axis[0])).toBeGreaterThan(0.95);
    }
    const run = (nodes: StrandNode[]) => nodes.filter(twined).map((n) => n.position[0]);
    const xs = skeleton.strands.map((s) => run(s.nodes)).filter((x) => x.length > 10)[0]!;
    expect(Math.abs(xs[xs.length - 1]! - xs[0]!)).toBeGreaterThan(0.4);
    // Leaf stalks hook round the wire: each hook circles its axis closely, more than half a turn.
    expect(skeleton.hooks.length).toBeGreaterThan(5);
    const leafIds = new Set(skeleton.leaves.map((l) => l.id));
    for (const hook of skeleton.hooks) {
      expect(leafIds.has(hook.leaf)).toBe(true);
      const around = hook.points.map((p) => Math.atan2(p[1] - 0.35, p[2] + 0.12));
      let turned = 0;
      for (let i = 1; i < around.length; i++) turned += Math.atan2(Math.sin(around[i]! - around[i - 1]!), Math.cos(around[i]! - around[i - 1]!));
      expect(Math.abs(turned) / (Math.PI * 2)).toBeGreaterThan(0.6);
      for (const p of hook.points) expect(Math.hypot(p[1] - 0.35, p[2] + 0.12)).toBeLessThan(0.012);
    }
    // A stem Twiner draws no hooks.
    expect(skeletonOf(createPlant(wisteria, { seed: 1, host: { objects: [wire(0.35)] } })).hooks).toEqual([]);
  });

  it('lets a Leader go of a level wire to look for a Support higher up', () => {
    const plant = createPlant({ ...clematis, climber: { ...clematis.climber, reach: [5, 5] } }, { seed: 1, host: { objects: [wire(0.35), wire(0.75)] } });
    const leaders = skeletonOf(plant).strands.filter((s) => s.level === 0);
    const onHigher = leaders.flatMap((l) => l.nodes).filter((n) => twined(n) && n.position[1] > 0.7);
    expect(onHigher.length).toBeGreaterThan(5);
  });
});

/** The turns a Strand makes round the upright Supports it holds, seen from above (positive = anticlockwise). */
function uprightTurns(nodes: StrandNode[]): number {
  let angle = 0;
  for (let i = 1; i < nodes.length; i++) {
    const a = nodes[i - 1]!.twining?.support;
    const b = nodes[i]!.twining?.support;
    if (!a || !b || a.axis[1] < 0.9 || b.axis[1] < 0.9) continue;
    const u = [nodes[i - 1]!.position[0] - a.centre[0], nodes[i - 1]!.position[2] - a.centre[2]];
    const v = [nodes[i]!.position[0] - b.centre[0], nodes[i]!.position[2] - b.centre[2]];
    angle += Math.atan2(u[1]! * v[0]! - u[0]! * v[1]!, u[0]! * v[0]! + u[1]! * v[1]!);
  }
  return angle / (Math.PI * 2);
}

describe('Twiners on the Trellis Demo Host', () => {
  it('Wisteria climbs the trellis, winding anticlockwise round its slats, and never holds the wall', () => {
    const plant = createPlant(wisteria, { seed: 4, host: { objects: [trellis()] } });
    const nodes = nodesOf(plant);
    const held = nodes.filter(twined);
    expect(held.length).toBeGreaterThan(nodes.length / 4);
    expect(Math.max(...held.map((n) => n.position[1]))).toBeGreaterThan(1.5);
    // Held only by slats and wires (thinner than 20 cm), never by the 50 cm wall behind them.
    for (const node of held) expect(node.twining!.support!.radius * 2).toBeLessThan(0.2);
    for (const node of held) expect(node.position[2]).toBeGreaterThan(-0.2);
    const turns = skeletonOf(plant).strands.filter((s) => s.level === 0).map((s) => uprightTurns(s.nodes));
    expect(turns.some((t) => t > 2)).toBe(true);
    expect(turns.every((t) => t > -0.5)).toBe(true);
  });

  it('Clematis twines the trellis with hooked leaf stalks, and its Side Strands find Supports of their own', () => {
    const plant = createPlant(clematis, { seed: 4, host: { objects: [trellis()] } });
    const skeleton = skeletonOf(plant);
    const held = nodesOf(plant).filter(twined);
    expect(held.length).toBeGreaterThan(nodesOf(plant).length / 4);
    expect(Math.max(...held.map((n) => n.position[1]))).toBeGreaterThan(1);
    for (const node of held) expect(node.twining!.support!.radius * 2).toBeLessThan(0.03);
    expect(skeleton.hooks.length).toBeGreaterThan(20);
    const sides = skeleton.strands.filter((s) => s.level === 1);
    expect(sides.some((s) => s.nodes.slice(4).some(twined))).toBe(true);
  });

  it('is the same Twiner for the same Seed and Host, and another for another Seed', () => {
    const a = createPlant(wisteria, { seed: 4, host: { objects: [trellis()] } });
    expect(hashPlantData(createPlant(wisteria, { seed: 4, host: { objects: [trellis()] } }).data)).toBe(hashPlantData(a.data));
    expect(hashPlantData(createPlant(wisteria, { seed: 5, host: { objects: [trellis()] } }).data)).not.toBe(hashPlantData(a.data));
  });
});

describe('Flowers and Fruit on a Climber', () => {
  it('sit on its adult Strands only, counted per metre: racemes hang, Fruit hangs by its Hang', () => {
    const flowering: ClimberDefinitionInput = {
      ...wisteria,
      climber: { ...wisteria.climber, adultFrom: 0.4 },
      flowers: { type: 'raceme', count: 3, size: 0.2, sizeVariation: 0.2 },
      fruit: { type: 'pod', count: 1.5, size: 0.12, sizeVariation: 0.2, hang: 1 },
    };
    const plant = createPlant(flowering, { seed: 1, host: { objects: [trellis()] } });
    const skeleton = skeletonOf(plant);
    const adultFrom = 0.4 * skeleton.reach;
    const strands = new Map(skeleton.strands.map((s) => [s.id, s]));
    const adultLength = skeleton.strands.reduce((sum, s) => sum + s.nodes.filter((n, i) => i > 0 && n.distance > adultFrom).length * 0.05, 0);
    for (const [parts, perMetre] of [[skeleton.flowers, 3], [skeleton.fruit, 1.5]] as const) {
      expect(parts.length).toBeGreaterThan(adultLength * perMetre * 0.7);
      expect(parts.length).toBeLessThan(adultLength * perMetre * 1.3);
      for (const part of parts) {
        const strand = strands.get(part.branch)!;
        const nearest = strand.nodes.reduce((a, b) => (dist(a.position, part.position) < dist(b.position, part.position) ? a : b));
        expect(dist(nearest.position, part.position)).toBeLessThan(0.05);
        expect(nearest.distance).toBeGreaterThan(adultFrom - 0.06);
        expect(part.direction[1]).toBeLessThan(-0.8);
      }
    }
    expect(plant.data.flowers.positions.length).toBeGreaterThan(0);
    expect(plant.data.fruit.positions.length).toBeGreaterThan(0);
    expect(hashPlantData(createPlant(flowering, { seed: 1, host: { objects: [trellis()] } }).data)).toBe(hashPlantData(plant.data));
  });
});

describe('the Twiner Species', () => {
  it('ship Chinese Wisteria (stem, anticlockwise) and Clematis montana (leaf stalk), both valid', () => {
    expect(speciesNames('climber')).toEqual(expect.arrayContaining(['chinese-wisteria', 'clematis-montana']));
    for (const species of [chineseWisteria, clematisMontana]) expect(parseSpecies(species)).toEqual(species);
    expect(chineseWisteria.climber).toMatchObject({ climbs: 'twine', twining: { type: 'stem', hand: 'anticlockwise', maxSupport: 0.2 } });
    expect(clematisMontana.climber).toMatchObject({ climbs: 'twine', twining: { type: 'leafStalk', maxSupport: 0.03 } });
    expect(chineseWisteria.flowers?.type).toBe('raceme');
    expect(chineseWisteria.fruit?.type).toBe('pod');
    expect(clematisMontana.fruit?.type).toBe('seedhead');
  });

  it('flower and fruit in Season: wisteria racemes on bare wood in spring, then pods; clematis in late spring, then seedheads', () => {
    const at = (species: typeof chineseWisteria, season: number) => evaluateSeason(species.season, season);
    // Wisteria (0 = 1 March): racemes in May before the leaves are out, pods from July into winter.
    expect(at(chineseWisteria, 0.18).flowers).toBeGreaterThan(0.9);
    expect(at(chineseWisteria, 0.15).leafCoverage).toBeLessThan(0.6);
    expect(at(chineseWisteria, 0.5).flowers).toBe(0);
    expect(at(chineseWisteria, 0.12).fruit).toBe(0);
    expect(at(chineseWisteria, 0.55).fruit).toBeGreaterThan(0.9);
    expect(at(chineseWisteria, 0.9).leafCoverage).toBe(0);
    // Clematis montana: flowers in May-June, seedheads Jul-Nov.
    expect(at(clematisMontana, 0.21).flowers).toBeGreaterThan(0.9);
    expect(at(clematisMontana, 0.45).flowers).toBe(0);
    expect(at(clematisMontana, 0.55).fruit).toBeGreaterThan(0.9);
    expect(at(clematisMontana, 0.1).fruit).toBe(0);
  });

  it('keep their Max Support at a Target Height (the Host keeps its size), and scale their Pitch', async () => {
    const realistic = await loadStyle('realistic');
    const twice = realistic.apply(chineseWisteria, undefined, { targetHeight: { scale: 2 } });
    expect(twice.climber.twining).toEqual({ ...chineseWisteria.climber.twining, pitch: chineseWisteria.climber.twining!.pitch * 2 });
  });

  it('are drawn by every Style, twine the trellis with their Flowers and Fruit, and are deterministic per Seed', async () => {
    for (const name of STYLE_NAMES) {
      const style = await loadStyle(name);
      for (const species of [chineseWisteria, clematisMontana]) {
        const definition = style.apply(species);
        expect(definition.climber.twining, name).toEqual(species.climber.twining);
        const plant = createPlant(definition, { seed: 7, host: { objects: [trellis()] } });
        expect(nodesOf(plant).filter(twined).length, `${name} ${species.id}`).toBeGreaterThan(20);
        expect(plant.data.flowers.positions.length, `${name} ${species.id}`).toBeGreaterThan(0);
        expect(plant.data.fruit.positions.length, `${name} ${species.id}`).toBeGreaterThan(0);
        expect(hashPlantData(createPlant(definition, { seed: 7, host: { objects: [trellis()] } }).data)).toBe(hashPlantData(plant.data));
        expect(hashPlantData(createPlant(definition, { seed: 8, host: { objects: [trellis()] } }).data)).not.toBe(hashPlantData(plant.data));
      }
    }
  });
});

const dist = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
