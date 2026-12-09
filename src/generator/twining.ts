import type { TwiningDefinition } from '../definition';
import { cos, pow, sin } from '../math';
import type { RandomStream } from '../random';
import { GROUND, type HostSurface, type SurfaceHit } from './host-surface';
import type { StrandNode, TwinedSupport, TwineState, Vec3 } from './types';
import { add, cross, dot, length, normalize, perpendicular, rotate, scale, sub } from './vec';

// The Twiner's Strand step (ADR 0037). A Twiner never clings to a surface: where a Strand touches its Host it
// measures it (one ray across for the thickness, rays along for the axis), and anything thinner than its Max
// Support is a Support it winds round (stem) or runs along and hooks (leaf stalk). A free tip searches within
// Reach for the nearest Support above it; with none, a shoot leans up a short free length, flops over and
// sprawls on the ground, still searching. It is never tied in.

const UP: Vec3 = [0, 1, 0];
const DEG = Math.PI / 180;

/** Weights of a free Twiner step: its own heading, the random wander, the lean up, and the pull to a Support found. */
const MOMENTUM = 0.6;
const WANDER = 0.3;
const LEAN_UP = { leader: 0.35, side: 0.15 };
const SEEK = 1.4;
/** Down pull on a searching shoot at its stand length (it grows with the square of its free length). */
const FLOP = 1.6;
/** Down pull on a Curtain once it has hung {@link CURTAIN_BEND} metres free (as a Clinger's Curtain). */
const CURTAIN_GRAVITY = 2.5;
const CURTAIN_BEND = 0.4;
/** How long a Curtain may hang (metres free) at Hang 0 and at Hang 1. */
const CURTAIN_MIN = 0.3;
const CURTAIN_MAX = 1.5;
/**
 * Stand length: how far a shoot holds itself up before it bends over, metres per metre of Strand radius,
 * kept within {@link STAND_RANGE} (a thick wisteria shoot stands about a metre, a thin clematis one 40 cm).
 */
const STAND_PER_RADIUS = 60;
const STAND_RANGE = [0.4, 1.1] as const;
/** A shoot hanging free this many stand lengths without finding the ground or a Support ends there. */
const STAND_LIMIT = 3;
/** Search for a Support every this many metres of free growth, within these radii of the tip (capped by the Reach left). */
const SEARCH_EVERY = 0.2;
const SEARCH_RINGS = [0.15, 0.35, 0.7, 1.2];
/** Probe directions of one search ring: round the tip level and 45° up, and straight up. */
const SEARCH_DIRECTIONS: Vec3[] = [
  ...[0, 1, 2, 3, 4, 5].map((k): Vec3 => [cos((k * 60 + 30) * DEG), 0, sin((k * 60 + 30) * DEG)]),
  ...[0, 1, 2, 3, 4, 5].map((k): Vec3 => normalize([cos(k * 60 * DEG), 1, sin(k * 60 * DEG)])),
  UP,
];
/** A Support found counts as "above" the tip down to this far below it, metres. */
const SEARCH_BELOW = 0.05;
/** How long the rays along a Support probe its axis, metres. */
const AXIS_PROBE = 0.5;
/** An axis steeper than this (|y| of the unit axis) is climbed upward; a flatter one is level and run along. */
const LEVEL = 0.4;
/** A Leader on a level Support runs along it at least this far, then lets go by this chance per metre ... */
const LEVEL_RUN = 0.5;
const LET_GO_PER_METRE = 1.2;
/** ... and looks for a Support at least this far above where it let go. */
const LET_GO_RISE = 0.1;
/** A free tip takes hold of a Support this close to its surface (beyond its clearance), metres. */
const TAKE_HOLD = 0.06;
/** A held Strand looks for its Support this far off the Support's surface (and finds it within four times that), metres. */
const HELD_PROBE = 0.003;
/** A Side Strand takes hold of no Support in its first this many metres (it grows away from its Leader's). */
const SIDE_HOLD_OFF = 0.15;
/** A leaf-stalk Twiner's stem wanders round its Support this much per step, radians (either way). */
const STALK_WANDER = 0.3;
/** A surface with a normal up more than this carries a shoot lying on it (the ground, a ledge). */
const LYING = 0.7;
/** Leaders fan out from upright by this lean (a share of up), Side Strands leave at 35-75° to their Leader. */
const LEADER_LEAN = 0.35;
const SIDE_ANGLE = [35, 75] as const;

/** What the Twiner step reads from its Definition and Plant. */
export interface TwinerRules {
  twining: TwiningDefinition;
  /** Strand radius at the Rooting Point, metres. */
  radius: number;
  /** How far a Strand's centre line sits off what it rests on, metres. */
  clearance: number;
  /** Hang (0..1): the share of Side Strands that hang as Curtains, and how long a Curtain hangs. */
  hang: number;
  /** The Reach, metres. */
  reach: number;
}

/** A Twiner's Host surfaces with the ground plane under them (its shoots flop and sprawl on the ground). */
export function twinerSurface(host: HostSurface | undefined): HostSurface {
  if (!host) return GROUND;
  const nearer = (a: SurfaceHit | null, b: SurfaceHit | null) => (!a ? b : !b ? a : b.distance < a.distance ? b : a);
  return {
    closest: (point, maxDistance) => nearer(host.closest(point, maxDistance), GROUND.closest(point, maxDistance)),
    hit: (from, to) => nearer(host.hit(from, to), GROUND.hit(from, to)),
  };
}

/** How far a shoot of this Twiner stands free before it bends over, metres. */
const standLength = (rules: TwinerRules) => Math.min(Math.max(rules.radius * STAND_PER_RADIUS, STAND_RANGE[0]), STAND_RANGE[1]);

/** The first node of Leader `k` of `count`: rooted in the ground at the Plant's origin, standing up, fanned round. */
export function twinerLeader(k: number, count: number, random: RandomStream, rules: TwinerRules): StrandNode {
  const angle = ((k + 0.5 + random.range(-0.4, 0.4)) / count) * Math.PI * 2;
  const heading = normalize([cos(angle) * LEADER_LEAN, 1, sin(angle) * LEADER_LEAN]);
  const twining: TwineState = { support: null, leader: true, along: 0, above: null, target: null, searched: null, holdFrom: 0 };
  return { position: [0, rules.clearance, 0], heading, normal: null, distance: 0, free: 0, released: false, state: random.state, twining };
}

/**
 * The first node of a Side Strand off Leader node `node`: by Hang it hangs free as a Curtain (it never
 * searches), or it grows out at 35-75° to its Leader to search for and twine a Support of its own.
 */
export function twinerSide(node: StrandNode, random: RandomStream, rules: TwinerRules): StrandNode {
  const curtain = random.next() < rules.hang;
  const out = node.twining?.support ? sub(node.position, node.twining.support.centre) : perpendicular(node.heading);
  const away = normalize(sub(out, scale(node.heading, dot(out, node.heading))));
  const side = random.next() < 0.5 ? -1 : 1;
  const turned = rotate(node.heading, normalize(cross(node.heading, away)), side * random.range(SIDE_ANGLE[0], SIDE_ANGLE[1]) * DEG);
  const heading = normalize(add(turned, scale(away, 0.5)));
  const twining: TwineState = { support: null, leader: false, along: 0, above: null, target: null, searched: null, holdFrom: node.distance + SIDE_HOLD_OFF };
  return { ...node, heading, normal: null, free: 0, released: curtain, state: random.state, twining };
}

/** Whether a Twiner's Strand ends before `next`: a Curtain that hung its full length, or a shoot left hanging in the air. */
export function twinerEnds(next: StrandNode, rules: TwinerRules): boolean {
  if (next.normal) return false;
  if (next.released) return next.free > CURTAIN_MIN + (CURTAIN_MAX - CURTAIN_MIN) * rules.hang;
  return next.free > standLength(rules) * STAND_LIMIT;
}

/**
 * One step of a Twiner's Strand. Where it touches a Support (anything thinner than Max Support) it winds
 * round it or runs along it; elsewhere it grows free: leaning up, flopping over by its free length, sliding
 * off what it runs into and lying where something carries it, and searching within Reach for a Support.
 */
export function twineStep(node: StrandNode, random: RandomStream, rules: TwinerRules, host: HostSurface | undefined, step: number): StrandNode {
  const state = node.twining!;
  if (host && !node.released && node.distance >= state.holdFrom) {
    const support = supportNear(node, rules, host);
    if (support) return wind(node, support, random, rules, step);
  }
  // Past the top or the end of an upright Support, a shoot flops over as a Curtain.
  const released = node.released || (!!state.support && Math.abs(state.support.axis[1]) >= LEVEL);
  return freeStep({ ...node, released }, random, rules, host, step);
}

/**
 * The Support the node touches, measured; null where it touches nothing thin enough. A free tip asks for the
 * Host surface nearest to it. A held one also asks right beside the Support it holds (level with the node,
 * all round it, just off its measured radius), so a wall or a
 * crossing slat behind the helix never makes it let go: it lets go only where that Support ends or grows too thick.
 */
function supportNear(node: StrandNode, rules: TwinerRules, host: HostSurface): TwinedSupport | null {
  const state = node.twining!;
  const held = state.support;
  const near = host.closest(node.position, rules.clearance + (held ? held.radius : 0) + TAKE_HOLD);
  if (!held) return near && (state.above === null || near.point[1] >= state.above) ? measureSupport(host, near, node, rules) : null;
  // Still inside the held Support level with the node: rays across from its axis find its sides.
  const level = add(held.centre, scale(held.axis, dot(sub(node.position, held.centre), held.axis)));
  const inside = section(host, level, held.axis, perpendicular(held.axis), rules.twining.maxSupport);
  if (inside) {
    const support = levelSupport(host, inside.centre, held.axis, inside.radius, node);
    if (support) return support;
  }
  const touched = near && measureSupport(host, near, node, rules);
  if (touched) return touched;
  // Right beside the held Support, all round it (another Support may cross it on one side).
  let out = sub(node.position, held.centre);
  out = sub(out, scale(held.axis, dot(out, held.axis)));
  out = length(out) > 1e-6 ? normalize(out) : perpendicular(held.axis);
  for (let k = 0; k < 4; k++) {
    const probe = add(held.centre, scale(rotate(out, held.axis, k * 90 * DEG), held.radius + HELD_PROBE));
    const beside = host.closest(probe, held.radius + HELD_PROBE * 4);
    const support = beside && measureSupport(host, beside, node, rules);
    if (support) return support;
  }
  return null;
}

/**
 * Measures the Host where the node touches it (`near`, a surface point): one ray across for the thickness,
 * on first contact rays along for the axis (the held Support's axis after that), then rays across the axis
 * for its centre and radius. Null where it is thicker or wider than Max Support.
 */
function measureSupport(host: HostSurface, near: SurfaceHit, node: StrandNode, rules: TwinerRules): TwinedSupport | null {
  const state = node.twining!;
  const max = rules.twining.maxSupport;
  const thickness = measureThickness(host, near, max);
  if (thickness === null) return null;
  const middle = sub(near.point, scale(near.normal, thickness / 2));
  const axis = orient(state.support ? state.support.axis : measureAxis(host, middle, near.normal, state.leader ? UP : node.heading), node.heading);
  const across = section(host, middle, axis, near.normal, max);
  if (!across) return null;
  return levelSupport(host, across.centre, axis, across.radius, node);
}

/**
 * The Support with its centre moved along its axis level with the node, so the Strand always moves on along
 * it; null where that point is not within the Support (past its end, or off it along a skew axis).
 */
function levelSupport(host: HostSurface, centre: Vec3, axis: Vec3, radius: number, node: StrandNode): TwinedSupport | null {
  const level = add(centre, scale(axis, dot(sub(node.position, centre), axis)));
  return host.closest(level, radius * 1.5 + 1e-3) ? { centre: level, axis, radius } : null;
}

/** The Host's thickness across at a surface point (one ray in along the normal), or null when thicker than `max`. */
function measureThickness(host: HostSurface, at: SurfaceHit, max: number): number | null {
  const inside = sub(at.point, scale(at.normal, 1e-4));
  const across = host.hit(inside, sub(at.point, scale(at.normal, max)));
  return across ? across.distance + 1e-4 : null;
}

/**
 * A Support's cross-section through `middle` (a point inside it): rays both ways across the axis, along the
 * normal and side to side, give its centre and its radius (half its widest extent, so a helix clears the
 * corners of a slat); null when it is wider than `max` either way.
 */
function section(host: HostSurface, middle: Vec3, axis: Vec3, normal: Vec3, max: number): { centre: Vec3; radius: number } | null {
  const side = cross(axis, normal);
  if (length(side) < 1e-6) return null;
  const w = normalize(side);
  let centre = middle;
  let widest = 0;
  for (const direction of [w, cross(w, axis)]) {
    const there = host.hit(centre, add(centre, scale(direction, max)))?.distance;
    const back = host.hit(centre, sub(centre, scale(direction, max)))?.distance;
    if (there === undefined || back === undefined || there + back > max) return null;
    centre = add(centre, scale(direction, (there - back) / 2));
    widest = Math.max(widest, there + back);
  }
  return { centre, radius: widest / 2 };
}

/**
 * The axis of a Support through `centre` (inside it): the longest of four directions across the surface
 * plane, by rays both ways from the centre; `prefer` (the axis so far, or the way it grows) where none is clearly longest.
 */
function measureAxis(host: HostSurface, centre: Vec3, normal: Vec3, prefer: Vec3): Vec3 {
  const u = perpendicular(normal);
  const v = cross(normal, u);
  let best: Vec3 = u;
  let longest = -1;
  let second = -1;
  for (let k = 0; k < 4; k++) {
    const angle = k * 45 * DEG;
    const direction = add(scale(u, cos(angle)), scale(v, sin(angle)));
    let extent = 0;
    for (const sign of [1, -1]) extent += host.hit(centre, add(centre, scale(direction, AXIS_PROBE * sign)))?.distance ?? AXIS_PROBE;
    if (extent > longest) {
      second = longest;
      longest = extent;
      best = direction;
    } else if (extent > second) second = extent;
  }
  if (longest - second > 0.02) return best;
  const along = sub(prefer, scale(normal, dot(prefer, normal)));
  return length(along) > 1e-3 ? normalize(along) : best;
}

/** A Support's axis turned the way the Strand climbs it: up, or along its heading on a level Support. */
function orient(axis: Vec3, heading: Vec3): Vec3 {
  if (Math.abs(axis[1]) >= LEVEL) return axis[1] < 0 ? scale(axis, -1) : axis;
  return dot(axis, heading) < 0 ? scale(axis, -1) : axis;
}

/**
 * One step held by a Support: a stem Twiner winds a helix round it by its Twining Hand and Pitch (anticlockwise
 * seen from above = turning right-handed about the upward axis); a leaf-stalk Twiner runs along it, its stem
 * wandering a little round it. A Leader on a level Support lets go after a while to look for one higher up.
 */
function wind(node: StrandNode, support: TwinedSupport, random: RandomStream, rules: TwinerRules, step: number): StrandNode {
  const state = node.twining!;
  const { axis, centre } = support;
  const radius = support.radius + rules.clearance;
  let e1 = sub(node.position, centre);
  e1 = sub(e1, scale(axis, dot(e1, axis)));
  if (length(e1) < 1e-6) e1 = perpendicular(axis);
  e1 = normalize(e1);
  const e2 = cross(axis, e1);
  const { type, hand, pitch } = rules.twining;
  let rise: number;
  let turn: number;
  if (type === 'stem') {
    const circumference = 2 * Math.PI * radius;
    rise = step / Math.sqrt(1 + (circumference / pitch) * (circumference / pitch));
    turn = ((rise * 2 * Math.PI) / pitch) * (hand === 'anticlockwise' ? 1 : -1);
  } else {
    rise = step * 0.95;
    turn = random.range(-STALK_WANDER, STALK_WANDER);
  }
  const level = add(centre, scale(axis, rise));
  const normal = add(scale(e1, cos(turn)), scale(e2, sin(turn)));
  const position = add(level, scale(normal, radius));
  const flat = Math.abs(axis[1]) < LEVEL;
  const along = flat ? state.along + step : 0;
  const twining: TwineState = { ...state, support: { centre: level, axis, radius: support.radius }, along, target: null, searched: null };
  const next: StrandNode = {
    position,
    heading: normalize(sub(position, node.position)),
    normal,
    distance: node.distance + step,
    free: 0,
    released: false,
    state: random.state,
    twining,
  };
  if (flat && state.leader && along > LEVEL_RUN && random.next() < LET_GO_PER_METRE * step) {
    // Let go of the level Support and look for one higher up.
    next.heading = normalize(add(scale(node.heading, 0.3), UP));
    next.normal = null;
    next.twining = { ...twining, support: null, along: 0, above: position[1] + LET_GO_RISE };
    next.state = random.state;
  }
  return next;
}

/**
 * One free step: momentum, a little random, a lean up (not on a Curtain), the pull towards the Support its
 * last search found, and a down pull by its free length (a searching shoot stands a while and then flops, a
 * Curtain hangs). It slides off what it runs into and lies on what carries it (the ground, a ledge), which
 * ends its free length; it never holds to a wall.
 */
function freeStep(node: StrandNode, random: RandomStream, rules: TwinerRules, host: HostSurface | undefined, step: number): StrandNode {
  let state: TwineState = { ...node.twining!, support: null };
  const surface = twinerSurface(host);
  if (!node.released && host && (state.searched === null || node.distance - state.searched >= SEARCH_EVERY - 1e-9)) {
    state = { ...state, target: searchSupport(node, rules, host, state.above), searched: node.distance };
  }
  const wish = add(scale(node.heading, MOMENTUM), scale(randomUnit(random), WANDER));
  if (!node.released) wish[1] += state.leader ? LEAN_UP.leader : LEAN_UP.side;
  if (!node.released && state.target) {
    const to = sub(state.target, node.position);
    if (length(to) > 1e-6) {
      const pull = add(wish, scale(normalize(to), SEEK));
      wish[0] = pull[0];
      wish[1] = pull[1];
      wish[2] = pull[2];
    }
  }
  wish[1] -= node.released
    ? CURTAIN_GRAVITY * pow(Math.min(node.free / CURTAIN_BEND, 1), 0.7)
    : FLOP * (node.free / standLength(rules)) * (node.free / standLength(rules));
  let direction = length(wish) > 1e-6 ? normalize(wish) : node.heading;
  let position = add(node.position, scale(direction, step));

  // It runs into something: slide along it (a Twiner is never held by a surface it cannot wind round).
  const blocked = surface.hit(node.position, position);
  if (blocked) {
    let slid = sub(direction, scale(blocked.normal, dot(direction, blocked.normal)));
    if (length(slid) < 1e-3) slid = perpendicular(blocked.normal);
    direction = normalize(slid);
    position = add(add(blocked.point, scale(blocked.normal, rules.clearance)), scale(direction, step * 0.7));
    const again = surface.hit(blocked.point, position);
    if (again) position = add(again.point, scale(again.normal, rules.clearance));
  }
  // Something below carries it: it lies there (sprawls), and its free length starts again. Never under the ground.
  let below = surface.closest(position, rules.clearance + step * 0.3);
  if (position[1] < rules.clearance) below = { point: [position[0], 0, position[2]], normal: UP, distance: Math.max(position[1], 0) };
  const lying = !!below && below.normal[1] > LYING;
  if (lying) position = add(below!.point, scale(below!.normal, rules.clearance));
  const moved = sub(position, node.position);
  let heading = length(moved) > 1e-6 ? normalize(moved) : direction;
  if (lying && heading[1] < 0) {
    const flat: Vec3 = [heading[0], 0, heading[2]];
    heading = length(flat) > 1e-6 ? normalize(flat) : perpendicular(UP);
  }
  return {
    position,
    heading,
    normal: lying ? below!.normal : null,
    distance: node.distance + step,
    free: lying ? 0 : node.free + step,
    released: node.released,
    state: random.state,
    twining: state,
  };
}

/**
 * How far from a node a Twiner's step may ask the Host anything, metres (for a Re-route, ADR 0029): its search
 * for Supports (the outer ring of probes, each asking its nearest surface within 0.6 ring), then measuring what
 * it found (thickness and width up to Max Support, rays along the axis) and holding on beside it.
 */
export function twinerReach(rules: TwinerRules): number {
  const outer = SEARCH_RINGS[SEARCH_RINGS.length - 1]! * 1.6;
  return outer + 2 * rules.twining.maxSupport + AXIS_PROBE + rules.clearance + rules.radius;
}

/**
 * The nearest point on a Support within Reach above the tip (a stand-in for circumnutation): rings of
 * probe points round the tip, each asking the Host for its nearest surface, measured for thickness.
 */
function searchSupport(node: StrandNode, rules: TwinerRules, host: HostSurface, above: number | null): Vec3 | null {
  const left = rules.reach - node.distance;
  const floor = Math.max(node.position[1] - SEARCH_BELOW, above ?? -Infinity);
  let best: Vec3 | null = null;
  let nearest = Infinity;
  for (const ring of SEARCH_RINGS) {
    if (ring > left || ring > nearest) break;
    for (const direction of SEARCH_DIRECTIONS) {
      const probe = add(node.position, scale(direction, ring));
      const near = host.closest(probe, ring * 0.6);
      if (!near || near.point[1] < floor) continue;
      const distance = length(sub(near.point, node.position));
      if (distance >= nearest || distance > left) continue;
      if (measureThickness(host, near, rules.twining.maxSupport) === null) continue;
      nearest = distance;
      best = near.point;
    }
  }
  return best;
}

/** A random unit vector from the stream. */
function randomUnit(random: RandomStream): Vec3 {
  const z = random.range(-1, 1);
  const a = random.range(0, Math.PI * 2);
  const r = Math.sqrt(1 - z * z);
  return [r * cos(a), z, r * sin(a)];
}
