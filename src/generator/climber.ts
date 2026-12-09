import type { ClimberDefinition } from '../definition';
import { cos, pow, sin } from '../math';
import { createRandom, seedRandom } from '../random';
import type { GrowContext, HabitSkeleton, StrandWood } from './habit';
import type { RideSample } from './host-surface';
import { strandRides } from './ride';
import { strandFlowers, strandFruit } from './strand-parts';
import { sculptStrands } from './strand-sculpt';
import { strandRings, twistStrand } from './strand-twist';
import { routeClimber, STRAND_STEP, type Routing, type StrandRules } from './strands';
import type { ClimberSkeleton, ClimberStrand, GrowthWindow, LeafGrowth, SkeletonHook, SkeletonLeaf, Vec3 } from './types';
import { add, cross, dot, length, lerp, normalize, perpendicular, rotate, scale, sub } from './vec';
import type { PartSway } from './wind';

/** A Strand's radius at its tip, as a share of its radius at the Rooting Point; Side Strands are thinner. */
const TIP_RADIUS = 0.3;
const SIDE_RADIUS = 0.65;
/** A clinging Strand's centre line sits this many radii off the surface. */
const CLEARANCE = 1.2;
/**
 * Curtain sway length, metres: a free part sways fully (`aWind.y` = 1) this far from its last cling, and
 * it is the Wind Response's height, so a Curtain's tip swings about a tenth of it in a Wind of strength 1.
 */
export const CURTAIN_SWAY = 1;
/** A leaf unfolds just behind its Strand's tip: this much Growth after the tip passed it, over this window. */
const LEAF_DELAY = 0.01;
const LEAF_UNFOLD = 0.08;
/** A leaf-stalk Twiner's hook: this many turns round its Support, drawn with this many points, as thick as this share of the Strand radius. */
const HOOK_TURNS = 1.25;
const HOOK_POINTS = 12;
const HOOK_RADIUS = 0.35;
/**
 * How far a clinging puff or clump sinks into its Strand, as a share of the leaf size: about half of it is then
 * below the Strand's centre line, so it sits half sunk against the Host instead of floating (ADR 0028).
 */
const SUNK_DEPTH = 0.1;
/** How far a Curtain leaf droops (its tip below the horizontal), and how much it turns at random to the light. */
const CURTAIN_DROOP = 0.4;

const DEG = Math.PI / 180;
const UP: Vec3 = [0, 1, 0];

/**
 * The skeleton builder of Habit Climber (ADR 0024, ADR 0029): routes Leaders and Side Strands over the
 * Host from the Rooting Point (ground cover without one), then lays leaves along them, counted per metre.
 *
 * Growth is a remap over this fixed routing: every segment gets a window from its distance to the Rooting
 * Point, Leaders over Growth 0..1 - Leader Lag and Side Strands exactly Leader Lag behind the Leader at the
 * place they branch off. Wind sway grows with the distance from the last cling.
 */
export function buildClimberSkeleton(definition: ClimberDefinition, seed: number, context: GrowContext): HabitSkeleton {
  const rules = climberRules(definition, seed, context);
  return dressClimber(definition, seed, routeClimber(rules, seed, context.host), rules, context);
}

/** What routing reads of a Climber Definition, its Seed and its runtime options: the Reach (the Seed's pick, lowered by the app's limit) and the rest. */
export function climberRules(definition: ClimberDefinition, seed: number, context: GrowContext): StrandRules {
  const block = definition.climber;
  const [min, max] = block.reach;
  const picked = min + (max - min) * seedRandom(seed, 'reach');
  const reach = Math.max(Math.min(picked, context.reach ?? Infinity), STRAND_STEP);
  return { block, reach, clearance: block.radius * CLEARANCE, points: context.points, clear: context.clear, mode: context.mode };
}

/**
 * The Growth at which a Strand of `level` reaches `distance` from the Rooting Point: Leaders over 0..1 - Leader
 * Lag, Side Strands exactly Leader Lag behind. Every part's Growth window starts here.
 */
export function strandTime(rules: StrandRules, level: number, distance: number): number {
  const lag = rules.block.leaderLag;
  return (level === 0 ? 0 : lag) + (distance / rules.reach) * (1 - lag);
}

/**
 * The second half of {@link buildClimberSkeleton}: a routing sculpted (ADR 0031) and dressed as a skeleton, with Growth windows,
 * leaves, Flowers and Fruit, Wind sway and what it Rides. A pure function of its inputs, so a replayed
 * routing that equals a fresh one dresses the same.
 */
export function dressClimber(definition: ClimberDefinition, seed: number, routing: Routing, rules: StrandRules, context: GrowContext): HabitSkeleton {
  const block = definition.climber;
  const { reach } = rules;
  // The Sculpt pass (ADR 0031): on the routed Strands, before anything is laid on them.
  const { strands, coverage, dormant } = sculptStrands(routing.strands, block.sculpts, seed);
  // Riding a Host Tree (ADR 0025): what each node copies from the Tree's wood where it clings.
  const rides = strandRides(strands, context.host, rules.clearance + STRAND_STEP);

  const time = (strand: ClimberStrand, distance: number) => strandTime(rules, strand.level, distance);
  // Drawn as the Style asks (ADR 0028): Twist on the free parts (cling wins) and its Sections per metre; Side
  // Strands one step coarser (a face fewer, at least 3, and half the Sections). The routing itself stays as it is.
  const wood: StrandWood[] = strands.map((routed, s) => {
    const drawn = twistStrand(routed, block, seed);
    const strand = drawn.strand;
    const side = strand.level !== 0;
    const sections = block.sections === undefined ? undefined : side ? block.sections / 2 : block.sections;
    const rings = strandRings(drawn, sections, block);
    return {
      strand,
      sides: side ? Math.max(3, block.sides - 1) : block.sides,
      ...(rings && { rings }),
      radii: strand.nodes.map((node) => block.radius * (strand.level === 0 ? 1 : SIDE_RADIUS) * (1 - (1 - TIP_RADIUS) * Math.min(node.distance / reach, 1))),
      segments: strand.nodes.slice(1).map((node, k) => ({ start: time(strand, strand.nodes[k]!.distance), end: time(strand, node.distance) })),
      // Parts on the Host ride it (a Scrambler leaning on a face too); free parts sway by their distance from the last hold.
      sway: strand.nodes.map((node) => (node.normal ? 0 : Math.min(node.free / CURTAIN_SWAY, 1))),
      rides: rides[s]!,
    };
  });

  const leaves: SkeletonLeaf[] = [];
  const leafGrowth: LeafGrowth[] = [];
  const leafSway: PartSway[] = [];
  const leafCling: (Vec3 | null)[] = [];
  const hooks: SkeletonHook[] = [];
  const hookWood: StrandWood[] = [];
  const hooking = block.twining?.type === 'leafStalk';
  const tintRandom = createRandom(seed).fork('leaves').fork('tint');
  const half = definition.variation.color / 2;
  const tint = [0, 1, 2].map(() => tintRandom.range(-half, half));
  wood.forEach(({ strand, segments, sway, radii, rides }) => {
    for (const leaf of strandLeaves(definition, seed, strand, radii, tint)) {
      // Leaves Sculpts: a leaf stays while its own stable random number is below the coverage there, so more coverage only adds leaves.
      if (seedRandom(seed, `sculpt/${leaf.leaf.id}`) >= coverage(strand.id, leaf.distance)) continue;
      const { segment, f } = leaf;
      const window = segments[segment]!;
      const start = Math.min(time(strand, leaf.distance) + LEAF_DELAY, 1);
      const unfold = { start, end: Math.min(start + LEAF_UNFOLD, 1) };
      leaves.push(leaf.leaf);
      leafCling.push(leaf.cling);
      leafGrowth.push({ leaf: unfold, twig: window, twigOrigin: strand.nodes[segment]!.position });
      const ride = rides?.[f < 0.5 ? segment : segment + 1];
      leafSway.push({ base: sway[segment]! + (sway[segment + 1]! - sway[segment]!) * f, gain: 0, flutter: true, ...(ride && { ride }) });
      const support = strand.nodes[segment]!.twining?.support;
      if (hooking && support) {
        const hook = hookRound(strand, leaf.leaf, support, block.radius * HOOK_RADIUS, seed);
        hooks.push(hook);
        hookWood.push(hookPart(hook, block.radius * HOOK_RADIUS, unfold, ride ?? null));
      }
    }
  });

  // Flowers and Fruit on the adult part of the Strands, each from its own stream (ADR 0026).
  const random = createRandom(seed);
  const fruit = strandFruit(definition, seed, wood, reach, random.fork('fruit'));
  const flowers = strandFlowers(definition, seed, wood, reach, random.fork('flowers'));

  const skeleton: ClimberSkeleton = { habit: 'climber', rootingPoint: routing.rootingPoint, reach, groundCover: routing.groundCover, strands, leaves, fruit: fruit.parts, flowers: flowers.parts, hooks, dormant };
  return {
    skeleton,
    growth: { branches: [], leaves: leafGrowth.map((g) => g.leaf), fruit: fruit.growth, flowers: flowers.growth, roots: [] },
    wood: [...wood, ...hookWood],
    leafGrowth,
    leafSway,
    leafCling,
    fruitSway: fruit.sway,
    flowerSway: flowers.sway,
    levels: 1,
    // Clinging parts ride the Host: no trunk sway; Curtains sway by their distance from the last cling.
    wind: { height: CURTAIN_SWAY, trunk: false },
  };
}

/**
 * A leaf-stalk Twiner's curled leaf stalk (ADR 0037): from its leaf's place on the Strand, about one and a
 * quarter turns round the Support's axis just off its surface, the Seed picking which way it curls.
 */
function hookRound(strand: ClimberStrand, leaf: SkeletonLeaf, support: { centre: Vec3; axis: Vec3; radius: number }, thickness: number, seed: number): SkeletonHook {
  const { axis } = support;
  const offset = sub(leaf.position, support.centre);
  const centre = add(support.centre, scale(axis, dot(offset, axis)));
  let e1 = sub(leaf.position, centre);
  e1 = length(e1) > 1e-6 ? normalize(e1) : perpendicular(axis);
  const e2 = cross(axis, e1);
  const way = seedRandom(seed, `hook/${leaf.id}`) < 0.5 ? -1 : 1;
  const radius = support.radius + thickness * 1.2;
  const points: Vec3[] = [];
  for (let j = 0; j <= HOOK_POINTS; j++) {
    const f = j / HOOK_POINTS;
    const angle = f * HOOK_TURNS * Math.PI * 2 * way;
    points.push(add(add(centre, scale(axis, f * thickness * 4)), scale(add(scale(e1, cos(angle)), scale(e2, sin(angle))), radius)));
  }
  return { strand: strand.id, leaf: leaf.id, points };
}

/**
 * A hook's wood: a thin Strand of its own that curls out over its leaf's unfold window and holds the Support
 * (no sway of its own; on a Host Tree it Rides with its leaf's ride).
 */
function hookPart(hook: SkeletonHook, thickness: number, unfold: GrowthWindow, ride: RideSample | null): StrandWood {
  const span = unfold.end - unfold.start;
  const nodes = hook.points.map((position, j) => ({
    position,
    heading: normalize(sub(hook.points[Math.min(j + 1, hook.points.length - 1)]!, hook.points[Math.max(j - 1, 0)]!)),
    normal: null,
    distance: j,
    free: 0,
    released: false,
    state: 0,
  }));
  return {
    strand: { id: `${hook.leaf}/hook`, parent: hook.strand, level: 1, nodes },
    sides: 3,
    radii: nodes.map(() => thickness),
    segments: nodes.slice(1).map((_, k) => ({ start: unfold.start + (span * k) / nodes.length, end: unfold.start + (span * (k + 1)) / nodes.length })),
    sway: nodes.map(() => 0),
    ...(ride && { rides: nodes.map(() => ride) }),
  };
}

/** A placed leaf with the segment (and fraction along it) of its Strand it grows on. */
interface StrandLeaf {
  leaf: SkeletonLeaf;
  distance: number;
  segment: number;
  f: number;
  /** The Host normal where it clings (it lies on the Host), null where it hangs free. */
  cling: Vec3 | null;
}

/**
 * Leaves along one Strand, one every `leafSpacing` metres (a little jittered), alternating sides. Where the
 * Strand clings a leaf lies flat on the Host facing out, pointing sideways and up, tilted up by Leaf Lift;
 * on a Curtain it hangs free, turned to the light and drooping a little. A Side Strand's first node is its
 * Leader's, so its leaves start one spacing out.
 */
function strandLeaves(definition: ClimberDefinition, seed: number, strand: ClimberStrand, radii: number[], tint: number[]): StrandLeaf[] {
  const { leafSpacing, leafLift } = definition.climber;
  const { size, sizeVariation, shape } = definition.leaves;
  // Puffs and clumps lie on the Host differently from flat leaves (ADR 0028).
  const solid = shape === 'puff' || shape === 'clump';
  const half = definition.variation.color / 2;
  const nodes = strand.nodes;
  if (nodes.length < 2) return [];
  const first = nodes[0]!.distance;
  const last = nodes[nodes.length - 1]!.distance;
  const out: StrandLeaf[] = [];
  for (let i = 0; ; i++) {
    const id = `${strand.id}/${i}`;
    const r = createRandom(seed).fork('leaves').fork(id);
    const distance = first + leafSpacing * (i + 0.5 + r.range(-0.3, 0.3));
    if (distance >= last) break;
    const segment = Math.min(Math.floor((distance - first) / STRAND_STEP), nodes.length - 2);
    const a = nodes[segment]!;
    const b = nodes[segment + 1]!;
    const f = Math.min(Math.max((distance - a.distance) / STRAND_STEP, 0), 1);
    const tangent = normalize(sub(b.position, a.position));
    const side = i % 2 === 0 ? 1 : -1;
    // A Twiner's leaves stand out from its stem (it never lies on a surface); a Clinger's lie on the Host.
    const hostNormal = definition.climber.climbs === 'twine' ? null : f < 0.5 ? (a.normal ?? b.normal) : (b.normal ?? a.normal);
    const radius = radii[segment]! + (radii[segment + 1]! - radii[segment]!) * f;
    let direction: Vec3;
    let normal: Vec3;
    let position = lerp(a.position, b.position, f);
    if (hostNormal) {
      // Flat on the Host, facing out, its tip sideways and up along the surface.
      const across = scale(normalize(cross(hostNormal, tangent)), side);
      const upAlong = sub(UP, scale(hostNormal, dot(UP, hostNormal)));
      const wish = add(across, scale(length(upAlong) > 1e-3 ? normalize(upAlong) : tangent, 0.8));
      direction = normalize(rotate(normalize(sub(wish, scale(hostNormal, dot(wish, hostNormal)))), hostNormal, r.range(-0.35, 0.35)));
      normal = hostNormal;
      // Leaf Lift: tilt it up and away from the Host (about the level line on the surface), with a little spread.
      // A puff or clump is not lifted but sits half sunk against the Host, its middle on the Strand (ADR 0028).
      const level = cross(hostNormal, UP);
      if (length(level) > 1e-3) {
        const axis = normalize(level);
        const lift = (solid ? 0 : leafLift * DEG) * r.range(0.7, 1.3);
        direction = rotate(direction, axis, -lift);
        normal = rotate(normal, axis, -lift);
      }
      position = solid ? sub(position, scale(hostNormal, size * SUNK_DEPTH)) : add(position, scale(hostNormal, radius));
    } else {
      // A Curtain leaf: free, its face turned to the light, pointing out to the side and drooping.
      normal = normalize([r.range(-0.4, 0.4), 1, r.range(-0.4, 0.4)]);
      const level = cross(tangent, UP);
      const out = scale(length(level) > 1e-3 ? normalize(level) : perpendicular(UP), side);
      const droop = normalize(add(out, scale(UP, -CURTAIN_DROOP)));
      direction = normalize(sub(droop, scale(normal, dot(droop, normal))));
    }
    const leafSize = size * (1 + r.range(-sizeVariation, sizeVariation)) * (0.85 + 0.15 * pow(Math.min((distance - first) / 0.5, 1), 0.5));
    const brightness = r.range(-half, half);
    out.push({
      leaf: {
        id,
        branch: strand.id,
        index: i,
        attach: (distance - first) / Math.max(last - first, 1e-6),
        position,
        direction,
        normal,
        size: leafSize,
        tint: tint.map((c) => 1 + c + brightness) as Vec3,
      },
      distance,
      segment,
      f,
      cling: hostNormal,
    });
  }
  return out;
}

