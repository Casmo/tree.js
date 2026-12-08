import type { ClimberBlock } from '../definition';
import { cos, pow, sin } from '../math';
import { randomStream, resumeRandom, seedRandom, type RandomStream } from '../random';
import { GROUND, type HostSurface, type SurfaceHit } from './host-surface';
import { twinerEnds, twinerLeader, twinerSide, twineStep, type TwinerRules } from './twining';
import type { ClimberStrand, StrandNode, Vec3 } from './types';
import { add, cross, dot, length, normalize, perpendicular, rotate, scale, sub } from './vec';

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

const DEG = Math.PI / 180;
const UP: Vec3 = [0, 1, 0];

/** What the step needs from a Climber Definition and its Plant. */
export interface StrandRules {
  block: ClimberBlock;
  /** The Reach this Climber grows to, metres. */
  reach: number;
  /** How far a clinging Strand's centre line sits off the surface, metres. */
  clearance: number;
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
  if (rules.block.climbs === 'twine') return routeTwiner(rules, seed, host);
  const near = host?.closest([0, 0, 0], rules.reach);
  const surface = near ? host! : GROUND;
  const root = near ?? GROUND.closest([0, 0, 0], Infinity)!;
  const rootingPoint = settle(root, rules.clearance, [0, 0, 0]);
  const strands: ClimberStrand[] = [];
  const { leaders } = rules.block;
  for (let k = 0; k < leaders; k++) {
    const id = String(k);
    const random = randomStream(seed, `strand/${id}`);
    const heading = leaderHeading(root.normal, k, leaders, random, rules.block.climbingTendency);
    const first: StrandNode = { position: rootingPoint, heading, normal: root.normal, distance: 0, free: 0, released: false, state: random.state };
    const leader: ClimberStrand = { id, parent: null, level: 0, nodes: grow(first, rules.reach, rules, surface) };
    strands.push(leader, ...sideStrands(leader, rules, seed, surface));
  }
  return { rootingPoint, groundCover: !near, strands };
}

/**
 * Routes a Twiner (ADR 0037): rooted in the ground at the Plant's origin (it never settles on a wall), its
 * Leaders stand up from there and search for Supports; without any it sprawls over the ground plane.
 */
function routeTwiner(rules: StrandRules, seed: number, host: HostSurface | undefined): Routing {
  const strands: ClimberStrand[] = [];
  const { leaders } = rules.block;
  const twiner = twinerRules(rules);
  for (let k = 0; k < leaders; k++) {
    const id = String(k);
    const random = randomStream(seed, `strand/${id}`);
    const first = twinerLeader(k, leaders, random, twiner);
    const leader: ClimberStrand = { id, parent: null, level: 0, nodes: grow(first, rules.reach, rules, host) };
    strands.push(leader, ...sideStrands(leader, rules, seed, host));
  }
  return { rootingPoint: strands[0]!.nodes[0]!.position, groundCover: !host, strands };
}

/** What the Twiner step reads (a Twiner's Definition always has its `twining` block). */
function twinerRules({ block, reach, clearance }: StrandRules): TwinerRules {
  return { twining: block.twining!, radius: block.radius, clearance, hang: block.hang, reach };
}

/** A Leader's first heading: along the surface, fanned round "up the surface" (or round the ground plane). */
function leaderHeading(normal: Vec3, k: number, count: number, random: RandomStream, tendency: number): Vec3 {
  const upAlong = sub(UP, scale(normal, dot(UP, normal)));
  const jitter = random.range(-0.5, 0.5);
  if (length(upAlong) < 0.2) {
    // Flat ground (or a ceiling): spread evenly all round.
    const angle = ((k + 0.5 + jitter * 0.8) / count) * Math.PI * 2;
    return rotate(perpendicular(normal), normal, angle);
  }
  const fan = count > 1 ? ((k / (count - 1)) * 2 - 1) * LEADER_FAN : 0;
  // A weak Climbing Tendency fans out wider.
  return rotate(normalize(upAlong), normal, (fan * (1.4 - 0.4 * tendency) + jitter * 20) * DEG);
}

/** Side Strands off a Leader: one per Side Strand place (every `sideSpacing` metres) that its Density keeps. */
function sideStrands(leader: ClimberStrand, rules: StrandRules, seed: number, host: HostSurface | undefined): ClimberStrand[] {
  const { sideSpacing, density } = rules.block;
  const out: ClimberStrand[] = [];
  let place = 1;
  leader.nodes.forEach((node, i) => {
    if (i === 0 || node.distance < place * sideSpacing) return;
    const k = Math.floor(node.distance / sideSpacing);
    place = k + 1;
    const id = `${leader.id}.${k}`;
    if (seedRandom(seed, `side/${id}`) >= density) return;
    const random = randomStream(seed, `strand/${id}`);
    const reach = Math.min(rules.reach, node.distance + rules.reach * SIDE_SHARE);
    if (rules.block.climbs === 'twine') {
      out.push({ id, parent: leader.id, level: 1, nodes: grow(twinerSide(node, random, twinerRules(rules)), reach, rules, host) });
      return;
    }
    const side = random.next() < 0.5 ? -1 : 1;
    const axis = node.normal ?? normalize(cross(node.heading, cross(UP, node.heading)));
    const heading = rotate(node.heading, length(axis) > 0.5 ? axis : perpendicular(node.heading), side * random.range(SIDE_ANGLE[0], SIDE_ANGLE[1]) * DEG);
    const first: StrandNode = { ...node, heading, state: random.state };
    out.push({ id, parent: leader.id, level: 1, nodes: grow(first, reach, rules, host!) });
  });
  return out;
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
    let node = from;
    while (node.distance + STRAND_STEP <= reach + 1e-9) {
      const next = twineStep(node, random, twiner, host, STRAND_STEP);
      if (twinerEnds(next, twiner)) break;
      nodes.push(next);
      node = next;
    }
    return nodes;
  }
  const surface = host ?? GROUND;
  const curtain = CURTAIN_MIN + (CURTAIN_MAX - CURTAIN_MIN) * rules.block.hang;
  let node = from;
  while (node.distance + STRAND_STEP <= reach + 1e-9) {
    const next = node.normal ? clingStep(node, random, rules, surface) : freeStep(node, random, rules, surface);
    if (!next.normal && next.free > curtain) break;
    nodes.push(next);
    node = next;
  }
  return nodes;
}

/** A random unit vector from the stream. */
function randomUnit(random: RandomStream): Vec3 {
  const z = random.range(-1, 1);
  const a = random.range(0, Math.PI * 2);
  const r = Math.sqrt(1 - z * z);
  return [r * cos(a), z, r * sin(a)];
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

/** One step of a clinging Strand: along the surface, up by its Climbing Tendency; at an edge or overhang it may let go. */
function clingStep(node: StrandNode, random: RandomStream, rules: StrandRules, host: HostSurface): StrandNode {
  const normal = node.normal!;
  const wish = add(add(scale(node.heading, MOMENTUM), scale(randomUnit(random), WANDER)), scale(UP, CLIMB * rules.block.climbingTendency));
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
  if ((fellAway || overhang) && (!below || random.next() < rules.block.hang)) {
    return { ...free(node, target, random), released: true };
  }
  return clinging(node, settle(below!, clearance, target), below!.normal, random);
}

/** One step of a free Strand (a Curtain, or in the air): momentum, a little random, gravity by free length. */
function freeStep(node: StrandNode, random: RandomStream, rules: StrandRules, host: HostSurface): StrandNode {
  const wish = add(scale(node.heading, MOMENTUM), scale(randomUnit(random), FREE_WANDER));
  wish[1] -= GRAVITY * pow(Math.min(node.free / CURTAIN_BEND, 1), 0.7);
  const target = add(node.position, scale(normalize(wish), STRAND_STEP));
  const wall = host.hit(node.position, target);
  if (wall) return clinging(node, settle(wall, rules.clearance), wall.normal, random);
  if (!node.released) {
    const near = host.closest(target, rules.clearance + STRAND_STEP * 0.5);
    if (near) return clinging(node, settle(near, rules.clearance, target), near.normal, random);
  }
  return { ...free(node, target, random), released: node.released };
}

function clinging(node: StrandNode, position: Vec3, normal: Vec3, random: RandomStream): StrandNode {
  const moved = sub(position, node.position);
  const heading = length(moved) > 1e-6 ? normalize(along(moved, normal)) : node.heading;
  return { position, heading, normal, distance: node.distance + STRAND_STEP, free: 0, released: false, state: random.state };
}

function free(node: StrandNode, position: Vec3, random: RandomStream): StrandNode {
  return {
    position,
    heading: normalize(sub(position, node.position)),
    normal: null,
    distance: node.distance + STRAND_STEP,
    free: node.free + STRAND_STEP,
    released: false,
    state: random.state,
  };
}
