import { cos, pow, sin } from '../math';
import type { RandomStream } from '../random';
import { GROUND, type HostSurface, type SurfaceHit } from './host-surface';
import type { StrandNode, Vec3 } from './types';
import { add, dot, length, normalize, rotate, scale, sub } from './vec';

// The Scrambler's Strand step (GLOSSARY.md "Scrambler"): the same Luft-style step as a Clinger's with weak
// adhesion. A cane is stiff for a while and then arches over under its own weight. It leans on the Host where
// it touches it (it slides along it but never sticks), so a cane that rises past the top of a wall lets go and
// arches over it. Lying on a top surface or the ground, or tied in at an Attachment Point, it is held and stands
// stiff again from there; with nothing to lean on it arches over and sprawls on the ground.

/** How far a cane holds itself up before it arches over, metres of free length (its weight bends it fully by then). */
export const STAND = 2.5;
/** Weights of a step: the cane's own heading, the random wander, the rise while it stands, the down pull once it arches. */
const MOMENTUM = 1;
const WANDER = 0.1;
const RISE = 0.5;
const ARCH = 2;
/** How bent a cane that has gone over an edge is at least. */
const HANGING = 0.5;
/** The most a cane turns in one step (radians): it is stiff, so it arches in a wide curve, never kinks. */
const MAX_TURN = 6 * (Math.PI / 180);
const MAX_TURN_COS = cos(MAX_TURN);
const MAX_TURN_SIN = sin(MAX_TURN);
/** A free cane within this distance of the Host leans toward it, by up to this weight. */
export const LEAN_RADIUS = 0.6;
const LEAN = 0.5;
/** How hard a leaning cane presses against the surface it leans on (keeps it on a wall it climbs). */
const PRESS = 0.3;
/** How far a cane springs away from the face it leaned on when it passes the edge (it arches over the top). */
const OVER = 0.8;
/** A surface whose normal points up more than this holds a cane lying on it (a top or the ground). */
const REST = 0.5;
/** A surface whose normal points down more than this is an overhang: a cane never leans under it. */
const OVERHANG = -0.5;
/** Canes stand up from the Rooting Point this far from upright (degrees): toward a Host, with none, and in Climber Mode trail. */
const TILT = [15, 35] as const;
const ALONE_TILT = [20, 40] as const;
const TRAIL_TILT = [55, 75] as const;
/** How far canes fan out either side of the way to the Host, degrees. */
const FAN = 55;
/** Height above the Rooting Point from which a Scrambler looks for a Host to lean on, metres. */
export const LEAN_HEIGHT = 0.5;

const DEG = Math.PI / 180;
const UP: Vec3 = [0, 1, 0];

/** The step's weights from the Species and the Climber Mode (as for a Clinger). */
export interface ScrambleWeights {
  /** Weight of "up" (negative: down). */
  climb: number;
  /** How long a cane may hang past an edge, metres (0: it stops where it would let go). */
  curtain: number;
}

/** An Attachment Point pulling the cane: unit direction and weight. */
export interface ScramblePull {
  direction: Vec3;
  weight: number;
}

/** What a Scrambler step reads besides the node. */
export interface ScrambleContext {
  /** Where a clinging (leaning) cane's centre line sits off a surface, metres. */
  clearance: number;
  weights: ScrambleWeights;
  /** The Host plus the ground plane: what a cane leans or lies on. */
  surface: HostSurface;
  /** The Host alone (or nothing): what a free cane leans toward. */
  host: HostSurface | undefined;
  /** Share of the down pull on a cane strung toward an Attachment Point. */
  sag: number;
}

/** The Host with the ground plane under it: a Scrambler always roots in, and sprawls on, the ground. */
export function withGround(host: HostSurface | undefined): HostSurface {
  if (!host) return GROUND;
  const nearer = (a: SurfaceHit | null, b: SurfaceHit | null) => (!a ? b : !b ? a : b.distance < a.distance ? b : a);
  return {
    closest: (point, maxDistance) => nearer(host.closest(point, maxDistance), GROUND.closest(point, maxDistance)),
    hit: (from, to) => nearer(host.hit(from, to), GROUND.hit(from, to)),
  };
}

/**
 * A cane's first heading from the Rooting Point: up, tilted out, fanned round the way to `lean` (the Host
 * surface nearest the base) or spread all round without one; in Climber Mode trail (`climb` < 0) it leans far out.
 */
export function caneHeading(k: number, count: number, random: RandomStream, lean: Vec3 | null, climb: number): Vec3 {
  const jitter = random.range(-0.5, 0.5);
  const out = lean ? ([lean[0], 0, lean[2]] as Vec3) : null;
  const [low, high] = climb < 0 ? TRAIL_TILT : out ? TILT : ALONE_TILT;
  const tilt = (low + (high - low) * random.next()) * DEG;
  let direction: Vec3;
  if (out && length(out) > 1e-3) {
    const fan = count > 1 ? ((k / (count - 1)) * 2 - 1) * FAN : 0;
    direction = rotate(normalize(out), UP, (fan + jitter * 20) * DEG);
  } else {
    const azimuth = ((k + 0.5 + jitter * 0.8) / count) * Math.PI * 2;
    direction = [sin(azimuth), 0, cos(azimuth)];
  }
  return normalize(add(scale(UP, cos(tilt)), scale(direction, sin(tilt))));
}

/** How far a cane of this free length has arched over (0 standing .. 1 bent fully by its weight). */
const arch = (free: number) => pow(Math.min(free / STAND, 1), 3);

/**
 * One step of a Scrambler cane: momentum, a little random, a rise while it stands and a down pull as it arches,
 * toward a pulling Attachment Point. Free, it leans toward a Host nearby and comes to rest where it runs into a
 * surface; leaning, it slides along the surface and lets go at an edge or overhang (so it arches over the top).
 */
export function scrambleStep(node: StrandNode, random: RandomStream, step: number, context: ScrambleContext, toward: ScramblePull | null): StrandNode {
  const { weights, surface, clearance } = context;
  // Past an edge it no longer stands: it hangs over, at least half bent.
  const bent = node.released ? Math.max(arch(node.free), HANGING) : arch(node.free);
  // Leaning on the Host it also heads up it by its Climbing Tendency; free, a cane keeps the way it grows.
  const rise = node.normal && !node.released ? RISE * weights.climb * (1 - bent) : 0;
  const lift = rise - ARCH * bent * (toward ? context.sag : 1);
  // Leaning on a face, its weight drags it down the face; free, it bends by how far it leans from upright.
  const bend = node.normal ? scale(add(UP, along(UP, node.heading)), lift * 0.5) : scale(along(UP, node.heading), lift);
  let wish = add(add(scale(node.heading, MOMENTUM), scale(randomUnit(random), WANDER)), bend);
  if (toward) wish = add(wish, scale(toward.direction, toward.weight));

  if (node.normal) {
    const normal = node.normal;
    let direction = along(sub(wish, scale(normal, PRESS)), normal);
    if (length(direction) < 1e-3) direction = along(node.heading, normal);
    if (length(direction) < 1e-6) direction = node.heading;
    direction = stiff(node.heading, normalize(direction));
    const target = add(node.position, scale(direction, step));
    const wall = surface.hit(node.position, target);
    if (wall) return leaning(node, settle(wall, clearance), wall.normal, step, random);
    const below = surface.closest(target, clearance + step);
    const fellAway = !below || below.distance > clearance + step * 0.2;
    // Weak adhesion: past an edge or under an overhang it always lets go.
    if (fellAway || below.normal[1] < OVERHANG) {
      const over = add(node.position, scale(normalize(sub(direction, scale(normal, OVER))), step));
      const top = surface.hit(node.position, over);
      if (top) return leaning(node, settle(top, clearance), top.normal, step, random);
      return { ...free(node, over, step, random), released: true };
    }
    return leaning(node, settle(below, clearance, target), below.normal, step, random);
  }

  // Free: it leans toward a Host nearby (unless an Attachment Point pulls it).
  const near = !toward && context.host ? context.host.closest(node.position, LEAN_RADIUS) : null;
  if (near && near.distance > 1e-6) wish = add(wish, scale(normalize(sub(near.point, node.position)), LEAN * (1 - near.distance / LEAN_RADIUS)));
  const target = add(node.position, scale(stiff(node.heading, normalize(wish)), step));
  const wall = surface.hit(node.position, target);
  if (wall) return leaning(node, settle(wall, clearance), wall.normal, step, random);
  const under = surface.closest(target, clearance + step * 0.5);
  if (under && dot(sub(target, node.position), under.normal) < 0) return leaning(node, settle(under, clearance, target), under.normal, step, random);
  return { ...free(node, target, step, random), released: node.released };
}

/** A cane is stiff: it turns at most {@link MAX_TURN} per step from `heading` toward the unit `wish`. */
function stiff(heading: Vec3, wish: Vec3): Vec3 {
  const c = dot(heading, wish);
  if (c >= MAX_TURN_COS) return wish;
  const side = sub(wish, scale(heading, c));
  if (length(side) < 1e-6) return heading;
  return normalize(add(scale(heading, MAX_TURN_COS), scale(normalize(side), MAX_TURN_SIN)));
}

/** True where a cane ends: it has hung its Curtain length past an edge (at once in Climber Mode climb). */
export function caneEnds(next: StrandNode, weights: ScrambleWeights): boolean {
  return next.released && !next.normal && (weights.curtain === 0 || next.free > STAND + weights.curtain);
}

/**
 * A cane leaning on (or lying on) a surface: held where it lies on a top or the ground, not on a steep face
 * (where a cane that came over an edge goes on hanging down).
 */
function leaning(node: StrandNode, position: Vec3, normal: Vec3, step: number, random: RandomStream): StrandNode {
  const moved = sub(position, node.position);
  const heading = length(moved) > 1e-6 ? along(moved, normal) : node.heading;
  return {
    position,
    heading: length(heading) > 1e-6 ? normalize(heading) : node.heading,
    normal,
    distance: node.distance + step,
    // Lying on a top or the ground it is held again. A steep face only keeps it in its plane and holds none
    // of its weight; past an edge it still hangs there.
    free: normal[1] > REST ? 0 : node.free + step,
    released: normal[1] > REST ? false : node.released,
    ...attachmentOf(node),
    state: random.state,
  };
}

function free(node: StrandNode, position: Vec3, step: number, random: RandomStream): StrandNode {
  return {
    position,
    heading: normalize(sub(position, node.position)),
    normal: null,
    distance: node.distance + step,
    free: node.free + step,
    released: false,
    ...attachmentOf(node),
    state: random.state,
  };
}

const attachmentOf = (node: StrandNode) => (node.attachment === undefined ? {} : { attachment: node.attachment });

/** Without the part of `v` along the unit `normal`. */
const along = (v: Vec3, normal: Vec3): Vec3 => sub(v, scale(normal, dot(v, normal)));

/** Where a cane sits on a surface hit: `clearance` off it, out towards `from` (round an edge) or else along the normal. */
function settle(hit: SurfaceHit, clearance: number, from?: Vec3): Vec3 {
  const out = from ? sub(from, hit.point) : null;
  const direction = out && length(out) > 1e-6 && dot(out, hit.normal) > 0 ? normalize(out) : hit.normal;
  return add(hit.point, scale(direction, clearance));
}

function randomUnit(random: RandomStream): Vec3 {
  const z = random.range(-1, 1);
  const a = random.range(0, Math.PI * 2);
  const r = Math.sqrt(1 - z * z);
  return [r * cos(a), z, r * sin(a)];
}

