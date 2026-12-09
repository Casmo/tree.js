import type { ClimberBlock } from '../definition';
import { pow } from '../math';
import { randomStream, resumeRandom, seedRandom, type RandomStream } from '../random';
import { entersZone, GROUND, type ClearZone, type HostPoint, type HostSurface, type SurfaceHit } from './host-surface';
import { twinerEnds, twinerLeader, twinerReach, twinerSide, twineStep, type TwinerRules } from './twining';
import { caneEnds, caneHeading, LEAN_HEIGHT, LEAN_RADIUS, scrambleStep, withGround } from './scrambling';
import type { ClimberStrand, StrandNode, Vec3 } from './types';
import { add, cross, DEG, dot, length, normalize, perpendicular, randomUnit, rotate, scale, sub, UP } from './vec';

// A clean-room Luft-style Strand step (research #183): momentum, random with a light upward bias,
// adhesion as "turn onto the surface" with a constant step length, gravity growing with free length.
// The GPL Ivy Generator code was not used.

/** Length of one growth step, metres: the distance between Strand nodes. */
export const STRAND_STEP = 0.05;
/** Weight of the Strand's own heading in a step. */
const MOMENTUM = 1;
/** Weight of the random direction in a step on the Host (and in the air). */
const WANDER = 0.6;
const FREE_WANDER = 0.25;
/** Weight of "up the surface" at Climbing Tendency 1. */
const CLIMB = 0.5;
/** Down pull on a free Strand once it has hung for {@link CURTAIN_BEND} metres (it grows with free length). */
const GRAVITY = 2.5;
const CURTAIN_BEND = 0.4;
/** How long a Curtain may hang (metres free) at Hang 0 and at Hang 1. */
const CURTAIN_MIN = 0.3;
const CURTAIN_MAX = 1.5;
/** A surface whose normal points down more than this is an overhang. */
const OVERHANG = -0.5;
/** Side Strands branch off at 35-75° to their Leader, and reach at most this share of the Reach. */
const SIDE_ANGLE = [35, 75] as const;
const SIDE_SHARE = 0.35;
/** How far Leaders fan out round "up the surface" at the Rooting Point, degrees either side. */
const LEADER_FAN = 70;
/**
 * Attachment Points pull a Strand that heads their way from this far, metres: a clinging Strand, and a free
 * one (in the air it reaches for the nearest hold, so twice as far). The pull grows as it comes nearer.
 */
const ATTRACT_RADIUS = 1.5;
const AIR_ATTRACT_RADIUS = 3;
/** Weight of the pull toward an Attachment Point at the point itself, on a surface and in the air. */
const ATTRACT = 1.5;
const AIR_ATTRACT = 3;
/** Share of gravity on a Strand strung toward an Attachment Point: it sags slightly. */
const SAG = 0.25;
/** A point pulls only Strands not heading away from it (cosine of the angle to the heading). */
const AHEAD = -0.2;
/** How long a Curtain may hang in Climber Mode trail, metres. */
const TRAIL_CURTAIN = 3;

/**
 * A Climber Mode (ADR 0024), picked by the app: `auto` climbs, then spills over and trails; `climb` never lets
 * go of the Host (no Curtains); `trail` heads down, spreads across and hangs long Curtains (a balcony planter).
 * It only changes weights, so each mode is stable per Seed.
 */
export type ClimberMode = 'auto' | 'climb' | 'trail';
export const CLIMBER_MODES: readonly ClimberMode[] = ['auto', 'climb', 'trail'];

/** What the step needs from a Climber Definition and its Plant. */
export interface StrandRules {
  block: ClimberBlock;
  /** The Reach this Climber grows to, metres. */
  reach: number;
  /** How far a clinging Strand's centre line sits off the surface, metres. */
  clearance: number;
  /** The Host's Attachment Points, in the Climber's space. */
  points?: readonly HostPoint[];
  /** The Host's Clear Zones, in the Climber's space: a Strand stops where it would enter one. */
  clear?: readonly ClearZone[];
  mode?: ClimberMode;
}

/** The step's weights from the Species and the Climber Mode. */
interface Weights {
  /** Weight of "up the surface" (negative: down it). */
  climb: number;
  /** Chance to let go at an edge or overhang. */
  hang: number;
  /** How long a Curtain may hang, metres. */
  curtain: number;
}

function weightsOf(rules: StrandRules): Weights {
  const { climbingTendency, hang } = rules.block;
  switch (rules.mode ?? 'auto') {
    case 'climb':
      return { climb: 0.5 + 0.5 * climbingTendency, hang: 0, curtain: 0 };
    case 'trail':
      return { climb: -0.5, hang: 1, curtain: TRAIL_CURTAIN };
    default:
      return { climb: climbingTendency, hang, curtain: CURTAIN_MIN + (CURTAIN_MAX - CURTAIN_MIN) * hang };
  }
}

/** The routed Strands of one Climber, before leaves and meshes. */
export interface Routing {
  rootingPoint: Vec3;
  groundCover: boolean;
  /** Leaders first, each followed by its Side Strands. */
  strands: ClimberStrand[];
}

/**
 * Routes a Climber over its Host: settles the Rooting Point (the Plant's origin) on the nearest Host
 * surface within the Reach, or spreads over {@link GROUND} without one, then grows the Leaders and their
 * Side Strands. Each Strand only reads its own random stream (Seed, Strand id) and the Host near it.
 */
export function routeClimber(rules: StrandRules, seed: number, host: HostSurface | undefined): Routing {
  const steps = routeSteps(rules, seed, host);
  for (;;) {
    const next = steps.next();
    if (next.done) return next.value.routing;
  }
}

/**
 * A routed region of the Host that changed (ADR 0030), in the Climber's space: the union of these boxes.
 * `surfaces` holds what Host queries read (meshes, Clear Zones), `points` the old and new places of
 * Attachment Points that moved, came or went.
 */
export interface HostChange {
  surfaces: readonly Box[];
  points: readonly Box[];
}

/** An axis-aligned box, in the Climber's space. */
export interface Box {
  min: Vec3;
  max: Vec3;
}

/** A routing to replay on a changed Host: what was routed, and where the Host changed since. */
export interface Replay {
  routing: Routing;
  change: HostChange;
}

/** A {@link routeSteps} result: the routing, and the Strands that grew anew from the distance they were cut at. */
export interface RouteResult {
  routing: Routing;
  /** Strand id → distance from the Rooting Point where it was cut and grown anew; absent for Strands kept whole. */
  cuts: Record<string, number>;
}

/**
 * {@link routeClimber} one Strand at a time: it yields after every Strand, so a caller can spread the work
 * over frames. With a `replay` it is a per-Strand replay (ADR 0029): every Strand keeps its nodes up to the
 * first one whose Host queries could reach the changed region and grows on from there with its stored random
 * state, and Side Strands spawned past that node grow anew; the result equals a fresh route on the new Host.
 */
export function* routeSteps(rules: StrandRules, seed: number, host: HostSurface | undefined, replay?: Replay): Generator<void, RouteResult> {
  const root = rootOf(rules, seed, host);
  const { surface } = root;
  // A Climber that turned to or from ground cover grows over another surface: nothing is kept.
  const previous = replay && replay.routing.groundCover === root.groundCover ? new Map(replay.routing.strands.map((s) => [s.id, s])) : null;
  const touches = replay ? touching(replay.change, rules) : () => true;
  const cuts: Record<string, number> = {};
  const replayStrand = (id: string, first: StrandNode, reach: number): StrandNode[] => {
    const old = previous?.get(id);
    if (!old || !sameNode(old.nodes[0]!, first)) {
      cuts[id] = first.distance;
      return grow(first, reach, rules, surface);
    }
    const cut = old.nodes.findIndex(touches);
    if (cut < 0) return old.nodes;
    cuts[id] = old.nodes[cut]!.distance;
    return [...old.nodes.slice(0, cut), ...grow(old.nodes[cut]!, reach, rules, surface)];
  };
  const strands: ClimberStrand[] = [];
  for (let k = 0; k < root.leaders.length; k++) {
    const id = String(k);
    const leader: ClimberStrand = { id, parent: null, level: 0, nodes: replayStrand(id, root.leaders[k]!, rules.reach) };
    strands.push(leader);
    yield;
    for (const side of sideStrands(leader, rules, seed, replayStrand)) {
      strands.push(side);
      yield;
    }
  }
  return { routing: { rootingPoint: root.rootingPoint, groundCover: root.groundCover, strands }, cuts };
}

/** Where a Climber starts: its Rooting Point, the surface its Strands grow over and each Leader's first node. */
interface Root {
  rootingPoint: Vec3;
  groundCover: boolean;
  /** Absent for a Twiner without a Host (its step adds the ground itself). */
  surface: HostSurface | undefined;
  leaders: StrandNode[];
}

function rootOf(rules: StrandRules, seed: number, host: HostSurface | undefined): Root {
  if (rules.block.climbs === 'twine') return twinerRoot(rules, seed, host);
  if (rules.block.climbs === 'scramble') return scramblerRoot(rules, seed, host);
  const near = nearestToRoot(host, rules);
  const points = rules.points ?? [];
  // Points and no surface within Reach: strung through the air from the Plant's own position.
  const strung = !near && points.length > 0;
  const surface = near ? host! : strung ? (host ?? NOTHING) : GROUND;
  const root = near ?? GROUND.closest(ORIGIN, Infinity)!;
  const rootingPoint: Vec3 = strung ? [0, 0, 0] : settleRoot(root, rules);
  const weights = weightsOf(rules);
  const leaders: StrandNode[] = [];
  for (let k = 0; k < rules.block.leaders; k++) {
    const random = randomStream(seed, `strand/${k}`);
    const heading = strung ? airHeading(points, random) : leaderHeading(root.normal, k, rules.block.leaders, random, weights.climb);
    leaders.push({ position: rootingPoint, heading, normal: strung ? null : root.normal, distance: 0, free: 0, released: false, state: random.state });
  }
  return { rootingPoint, groundCover: !near && !strung, surface, leaders };
}

/**
 * Where a Twiner starts (ADR 0037): at its Rooting Point, settled as a Clinger's on the nearest Host surface
 * within Reach or else on the ground; its Leaders stand up from there and search for Supports (it never
 * clings to that surface), and without any they sprawl over the ground plane.
 */
function twinerRoot(rules: StrandRules, seed: number, host: HostSurface | undefined): Root {
  const { leaders } = rules.block;
  const twiner = twinerRules(rules);
  const rootingPoint = settleRoot(nearestToRoot(host, rules) ?? GROUND.closest(ORIGIN, Infinity)!, rules);
  const firsts: StrandNode[] = [];
  for (let k = 0; k < leaders; k++) firsts.push(twinerLeader(k, leaders, randomStream(seed, `strand/${k}`), twiner, rootingPoint));
  return { rootingPoint, groundCover: !host, surface: host, leaders: firsts };
}

/** What the Twiner step reads (a Twiner's Definition always has its `twining` block). */
function twinerRules({ block, reach, clearance }: StrandRules): TwinerRules {
  return { twining: block.twining!, radius: block.radius, clearance, hang: block.hang, reach };
}

/**
 * Where a Scrambler starts: its canes stand up from its Rooting Point (settled as a Clinger's on the nearest
 * Host surface within Reach, else in the ground at the Plant's own position), fanned toward the Host surface
 * nearest them, lean on it and arch over; without a Host they arch over and sprawl on the ground.
 */
function scramblerRoot(rules: StrandRules, seed: number, host: HostSurface | undefined): Root {
  const base = nearestToRoot(host, rules);
  const rootingPoint: Vec3 = base ? settleRoot(base, rules) : [0, 0, 0];
  const near = host?.closest(add(rootingPoint, [0, LEAN_HEIGHT, 0]), rules.reach);
  const points = rules.points ?? [];
  const away = (point: HostPoint) => length(sub(point.position, rootingPoint));
  const nearest = points.length > 0 ? points.reduce((a, b) => (away(b) < away(a) ? b : a)).position : null;
  const lean = near?.point ?? nearest;
  const climb = weightsOf(rules).climb;
  const leaders: StrandNode[] = [];
  for (let k = 0; k < rules.block.leaders; k++) {
    const random = randomStream(seed, `strand/${k}`);
    const heading = caneHeading(k, rules.block.leaders, random, lean && sub(lean, rootingPoint), climb);
    leaders.push({ position: rootingPoint, heading, normal: null, distance: 0, free: 0, released: false, state: random.state });
  }
  return { rootingPoint, groundCover: !near && points.length === 0, surface: host ?? NOTHING, leaders };
}

/** The Plant's own position, where every Climber's Rooting Point starts before it settles. */
const ORIGIN: Vec3 = [0, 0, 0];

/** The Host surface nearest the Plant's own position within the Reach: what its Rooting Point settles on. */
const nearestToRoot = (host: HostSurface | undefined, rules: StrandRules) => host?.closest(ORIGIN, rules.reach) ?? null;

/** The Rooting Point settled on `hit`: a Strand's clearance off it, toward the Plant's own position. */
const settleRoot = (hit: SurfaceHit, rules: StrandRules): Vec3 => settle(hit, rules.clearance, ORIGIN);

/** True when two nodes are exactly the same (so growing on from either gives the same Strand). */
function sameNode(a: StrandNode, b: StrandNode): boolean {
  const same = (u: Vec3 | null, v: Vec3 | null) => u === v || (!!u && !!v && u[0] === v[0] && u[1] === v[1] && u[2] === v[2]);
  return (
    same(a.position, b.position) &&
    same(a.heading, b.heading) &&
    same(a.normal, b.normal) &&
    a.distance === b.distance &&
    a.free === b.free &&
    a.released === b.released &&
    a.attachment === b.attachment &&
    a.state === b.state &&
    JSON.stringify(a.twining) === JSON.stringify(b.twining)
  );
}

/**
 * Whether the step from a node could read the changed region: its Host queries (the step's ray, the
 * surface under its target, an Attachment Point it reaches, a Clear Zone it enters, a Scrambler's lean
 * toward a Host nearby, a Twiner's search for and measuring of Supports) all lie within a ball round the node; the pull of Attachment Points reaches further.
 */
function touching(change: HostChange, rules: StrandRules): (node: StrandNode) => boolean {
  const way = rules.block.climbs;
  const surfaces = 3 * STRAND_STEP + rules.clearance + (way === 'scramble' ? LEAN_RADIUS : way === 'twine' ? twinerReach(twinerRules(rules)) : 0);
  const points = AIR_ATTRACT_RADIUS + 2 * STRAND_STEP;
  const near = (p: Vec3, box: Box, radius: number) => {
    let d = 0;
    for (let i = 0; i < 3; i++) {
      const out = Math.max(box.min[i]! - p[i]!, 0, p[i]! - box.max[i]!);
      d += out * out;
    }
    return d <= radius * radius;
  };
  return (node) => change.surfaces.some((box) => near(node.position, box, surfaces)) || change.points.some((box) => near(node.position, box, points));
}

/** A Host with no surfaces at all (Attachment Points only). */
const NOTHING: HostSurface = { closest: () => null, hit: () => null };

/**
 * A Leader's first heading: along the surface, fanned round "up the surface" (or round the ground plane);
 * round "down the surface" when `climb` is negative (Climber Mode trail).
 */
function leaderHeading(normal: Vec3, k: number, count: number, random: RandomStream, climb: number): Vec3 {
  const upAlong = sub(UP, scale(normal, dot(UP, normal)));
  const jitter = random.range(-0.5, 0.5);
  if (length(upAlong) < 0.2) {
    // Flat ground (or a ceiling): spread evenly all round.
    const angle = ((k + 0.5 + jitter * 0.8) / count) * Math.PI * 2;
    return rotate(perpendicular(normal), normal, angle);
  }
  const fan = count > 1 ? ((k / (count - 1)) * 2 - 1) * LEADER_FAN : 0;
  // A weak Climbing Tendency fans out wider.
  return rotate(scale(normalize(upAlong), climb < 0 ? -1 : 1), normal, (fan * (1.4 - 0.4 * Math.max(climb, 0)) + jitter * 20) * DEG);
}

/** A Leader's first heading with only Attachment Points: toward the nearest one, a little jittered. */
function airHeading(points: readonly HostPoint[], random: RandomStream): Vec3 {
  let nearest = points[0]!.position;
  for (const point of points) if (length(point.position) < length(nearest)) nearest = point.position;
  const jitter = scale(randomUnit(random), 0.3);
  const toward = length(nearest) > 1e-6 ? normalize(nearest) : UP;
  return normalize(add(toward, jitter));
}

/** Side Strands off a Leader: one per Side Strand place (every `sideSpacing` metres) that its Density keeps. */
function* sideStrands(leader: ClimberStrand, rules: StrandRules, seed: number, grown: (id: string, first: StrandNode, reach: number) => StrandNode[]): Generator<ClimberStrand> {
  const { sideSpacing, density } = rules.block;
  let place = 1;
  for (let i = 1; i < leader.nodes.length; i++) {
    const node = leader.nodes[i]!;
    if (node.distance < place * sideSpacing) continue;
    const k = Math.floor(node.distance / sideSpacing);
    place = k + 1;
    const id = `${leader.id}.${k}`;
    if (seedRandom(seed, `side/${id}`) >= density) continue;
    const random = randomStream(seed, `strand/${id}`);
    const reach = Math.min(rules.reach, node.distance + rules.reach * SIDE_SHARE);
    if (rules.block.climbs === 'twine') {
      yield { id, parent: leader.id, level: 1, nodes: grown(id, twinerSide(node, random, twinerRules(rules)), reach) };
      continue;
    }
    const side = random.next() < 0.5 ? -1 : 1;
    const axis = node.normal ?? normalize(cross(node.heading, cross(UP, node.heading)));
    const heading = rotate(node.heading, length(axis) > 0.5 ? axis : perpendicular(node.heading), side * random.range(SIDE_ANGLE[0], SIDE_ANGLE[1]) * DEG);
    const first: StrandNode = { ...node, heading, state: random.state };
    yield { id, parent: leader.id, level: 1, nodes: grown(id, first, reach) };
  }
}

/**
 * Grows a Strand on from its last node `from` until it is `reach` metres from the Rooting Point or a
 * Curtain has hung its full length. Everything a step reads is in the node it starts from, so replaying
 * from any node gives the same Strand.
 */
export function grow(from: StrandNode, reach: number, rules: StrandRules, host: HostSurface | undefined): StrandNode[] {
  const nodes = [from];
  const random = resumeRandom(from.state);
  if (rules.block.climbs === 'twine') {
    // A Twiner's Host may be absent (it sprawls on the ground plane); its step adds the ground itself.
    const twiner = twinerRules(rules);
    const clear = rules.clear ?? [];
    let node = from;
    while (node.distance + STRAND_STEP <= reach + 1e-9) {
      const next = twineStep(node, random, twiner, host, STRAND_STEP);
      if (twinerEnds(next, twiner)) break;
      // A Clear Zone prunes it where it would enter.
      if (clear.some((zone) => entersZone(zone, node.position, next.position))) break;
      nodes.push(next);
      node = next;
    }
    return nodes;
  }
  const weights = weightsOf(rules);
  const clear = rules.clear ?? [];
  // A Scrambler leans on the Host and lies on the ground under it; a Clinging Climber is always given one.
  const scrambler = rules.block.climbs === 'scramble';
  const ground = host ?? GROUND;
  const surface = scrambler ? withGround(host) : ground;
  const scramble = { clearance: rules.clearance, weights, surface, host, sag: SAG };
  let node = from;
  while (node.distance + STRAND_STEP <= reach + 1e-9) {
    const toward = pull(node, rules.points);
    let next: StrandNode;
    if (toward && toward.distance <= STRAND_STEP * 1.5) next = attach(node, toward.point, rules, surface, random);
    else if (scrambler) next = scrambleStep(node, random, STRAND_STEP, scramble, toward);
    else if (node.normal) next = clingStep(node, random, rules, weights, ground, toward);
    else next = freeStep(node, random, rules, ground, toward);
    if (scrambler) {
      if (caneEnds(next, weights)) break;
    } else if (!next.normal && next.free > weights.curtain && !toward) {
      // A Curtain stops once it has hung its length; a Strand strung toward a point does not give up.
      break;
    }
    // A Clear Zone prunes it where it would enter.
    if (clear.some((zone) => entersZone(zone, node.position, next.position))) break;
    nodes.push(next);
    node = next;
  }
  return nodes;
}

/** The Attachment Point pulling a Strand at `node`: the nearest one in range ahead of it, other than the last it clung at. */
interface Pull {
  point: HostPoint;
  /** Unit direction from the node to the point. */
  direction: Vec3;
  distance: number;
  /** Weight of the pull: grows from 0 at the edge of its range. */
  weight: number;
}

function pull(node: StrandNode, points: readonly HostPoint[] | undefined): Pull | null {
  if (!points?.length) return null;
  const radius = node.normal ? ATTRACT_RADIUS : AIR_ATTRACT_RADIUS;
  let best: Pull | null = null;
  for (const point of points) {
    if (point.name === node.attachment) continue;
    const offset = sub(point.position, node.position);
    const distance = length(offset);
    if (distance < 1e-6 || distance > radius || (best && distance >= best.distance)) continue;
    const direction = scale(offset, 1 / distance);
    if (dot(direction, node.heading) < AHEAD) continue;
    best = { point, direction, distance, weight: (node.normal ? ATTRACT : AIR_ATTRACT) * (1 - distance / radius) };
  }
  return best;
}

/**
 * The Strand reaches an Attachment Point and clings there: on the Host surface at the point when there is
 * one, else at the point itself in the air (held, so it sways from there).
 */
function attach(node: StrandNode, point: HostPoint, rules: StrandRules, host: HostSurface, random: RandomStream): StrandNode {
  const surface = host.closest(point.position, rules.clearance + STRAND_STEP);
  const position = surface ? settle(surface, rules.clearance, point.position) : point.position;
  const normal = surface?.normal ?? null;
  const moved = sub(position, node.position);
  const heading = length(moved) > 1e-6 ? normalize(normal ? along(moved, normal) : moved) : node.heading;
  return {
    position,
    heading: length(heading) > 1e-6 ? normalize(heading) : node.heading,
    normal,
    distance: node.distance + STRAND_STEP,
    free: 0,
    released: false,
    attachment: point.name,
    state: random.state,
  };
}

/** Without the part of `v` along the unit `normal`. */
const along = (v: Vec3, normal: Vec3): Vec3 => sub(v, scale(normal, dot(v, normal)));

/** Where a Strand sits on a surface hit: `clearance` off the surface, out towards `from` (round an edge) or else along the normal. */
function settle(hit: SurfaceHit, clearance: number, from?: Vec3): Vec3 {
  if (!from) return add(hit.point, scale(hit.normal, clearance));
  const out = sub(from, hit.point);
  const direction = length(out) > 1e-6 && dot(out, hit.normal) > 0 ? normalize(out) : hit.normal;
  return add(hit.point, scale(direction, clearance));
}

/**
 * One step of a clinging Strand: along the surface, up by its Climbing Tendency and toward a pulling
 * Attachment Point; at an edge or overhang it may let go, and it leaves the surface for a point off it.
 */
function clingStep(node: StrandNode, random: RandomStream, rules: StrandRules, weights: Weights, host: HostSurface, toward: Pull | null): StrandNode {
  const normal = node.normal!;
  if (toward && dot(sub(toward.point.position, node.position), normal) > rules.clearance + STRAND_STEP) {
    // The point lies off the surface: strung through the air toward it.
    return freeStep(node, random, rules, host, toward);
  }
  let wish = add(add(scale(node.heading, MOMENTUM), scale(randomUnit(random), WANDER)), scale(UP, CLIMB * weights.climb));
  if (toward) wish = add(wish, scale(toward.direction, toward.weight));
  let direction = along(wish, normal);
  if (length(direction) < 1e-3) direction = along(node.heading, normal);
  if (length(direction) < 1e-3) direction = perpendicular(normal);
  const target = add(node.position, scale(normalize(direction), STRAND_STEP));
  const { clearance } = rules;

  // Running into the Host (an inside corner): climb onto what it hit.
  const wall = host.hit(node.position, target);
  if (wall) return clinging(node, settle(wall, clearance), wall.normal, random);

  const below = host.closest(target, clearance + STRAND_STEP);
  const fellAway = !below || below.distance > clearance + STRAND_STEP * 0.2;
  const overhang = !!below && below.normal[1] < OVERHANG && normal[1] >= OVERHANG;
  // At an edge (the surface fell away under the tip) or entering an overhang, it lets go by Hang.
  if ((fellAway || overhang) && (!below || random.next() < weights.hang)) {
    return { ...free(node, target, random), released: true };
  }
  return clinging(node, settle(below!, clearance, target), below!.normal, random);
}

/**
 * One step of a free Strand (a Curtain, or in the air): momentum, a little random, gravity by free length.
 * Strung toward a pulling Attachment Point, it bends to it and gravity only makes it sag.
 */
function freeStep(node: StrandNode, random: RandomStream, rules: StrandRules, host: HostSurface, toward: Pull | null): StrandNode {
  let wish = add(scale(node.heading, MOMENTUM), scale(randomUnit(random), FREE_WANDER));
  if (toward) wish = add(wish, scale(toward.direction, toward.weight));
  wish[1] -= GRAVITY * (toward ? SAG : 1) * pow(Math.min(node.free / CURTAIN_BEND, 1), 0.7);
  const target = add(node.position, scale(normalize(wish), STRAND_STEP));
  const wall = host.hit(node.position, target);
  if (wall) return clinging(node, settle(wall, rules.clearance), wall.normal, random);
  if (!node.released && !toward) {
    const near = host.closest(target, rules.clearance + STRAND_STEP * 0.5);
    if (near) return clinging(node, settle(near, rules.clearance, target), near.normal, random);
  }
  return { ...free(node, target, random), released: node.released };
}

function clinging(node: StrandNode, position: Vec3, normal: Vec3, random: RandomStream): StrandNode {
  const moved = sub(position, node.position);
  const heading = length(moved) > 1e-6 ? normalize(along(moved, normal)) : node.heading;
  return { position, heading, normal, distance: node.distance + STRAND_STEP, free: 0, released: false, ...attachmentOf(node), state: random.state };
}

/** Carries the last Attachment Point a Strand clung at on to its next node. */
const attachmentOf = (node: StrandNode) => (node.attachment === undefined ? {} : { attachment: node.attachment });

function free(node: StrandNode, position: Vec3, random: RandomStream): StrandNode {
  return {
    position,
    heading: normalize(sub(position, node.position)),
    normal: null,
    distance: node.distance + STRAND_STEP,
    free: node.free + STRAND_STEP,
    released: false,
    ...attachmentOf(node),
    state: random.state,
  };
}
