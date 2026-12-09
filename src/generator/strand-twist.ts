// Twist and polygon detail on a Climber's Strands (ADR 0028). Both are drawing only: they move and thin out
// the swept Strand, never its routing (the skeleton's Strands stay as routed, so a Strand still replays from
// any node). Cling wins: a free part (a Curtain, a Strand strung between Attachment Points, a loose shoot)
// takes the Twist fully, a clinging part stays on its surface: a Snake wanders sideways along it, a
// Corkscrew lies straight.
import { cos, sin } from '../math';
import type { TwistSettings } from '../definition';
import { createRandom } from '../random';
import { STRAND_STEP } from './strands';
import type { ClimberStrand, StrandNode, Vec3 } from './types';
import { add, cross, dot, length, normalize, perpendicular, scale, sub } from './vec';

/** How far Twist 1 swings a Strand away from its course, or leans a Corkscrew off it (45°, as on a branch). */
const SWING = Math.PI / 4;
/** Twists per metre while `twists` is absent. */
export const DEFAULT_STRAND_TWISTS = 2;
/** The range of a Strand's Twists per metre (`climber.twists`). */
export const MIN_STRAND_TWISTS = 0.25;
export const MAX_STRAND_TWISTS = 16;
/** Sections a twisted part needs per turn for the turn to show (ADR 0015, 0016): as on a branch. */
const SECTIONS_PER_TURN = { snake: 3, corkscrew: 6 } as const;

const smoothstep = (x: number) => {
  const t = Math.min(Math.max(x, 0), 1);
  return t * t * (3 - 2 * t);
};

/** A Strand as it is drawn: its nodes moved by its Twist, and which nodes the Twist moves (they need extra Sections). */
export interface DrawnStrand {
  strand: ClimberStrand;
  twisted: boolean[];
}

/** Where a node is held, so the Twist must leave it in place: clinging to the Host, at an Attachment Point, or wound on a Support. */
const held = (node: StrandNode) => node.normal !== null || node.free <= 0 || !!node.twining?.support;

/**
 * The Strand with its Twist (ADR 0028). Free parts swing out at full strength, eased in over half a turn from
 * where they are held and back to the next hold; a Snake's clinging parts wander sideways in the surface, eased
 * in and out the same way at either end of the clinging run. Every Strand eases in from its first node, so a
 * Side Strand stays joined to its Leader. Each Strand draws from its own stream (`twist/<strand id>`), so the
 * Twist never shifts the routing or other parts. Without Twist the Strand itself comes back.
 */
export function twistStrand(strand: ClimberStrand, settings: TwistSettings, seed: number): DrawnStrand {
  const { nodes } = strand;
  const twist = settings.twist ?? 0;
  if (twist <= 0 || nodes.length < 2) return { strand, twisted: nodes.map(() => false) };
  const corkscrew = settings.twistStyle === 'corkscrew';
  const turn = 1 / (settings.twists ?? DEFAULT_STRAND_TWISTS);
  const ramp = turn / 2;
  const random = createRandom(seed).fork('twist').fork(strand.id);
  const n = nodes.length;
  const first = nodes[0]!.distance;
  const along = nodes.map((node) => node.distance - first);

  // How far each node is from the previous and the next hold, and from the previous and next free node.
  const fromHold = new Array<number>(n);
  const toHold = new Array<number>(n);
  const fromFree = new Array<number>(n);
  const toFree = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    const step = i === 0 ? Infinity : along[i]! - along[i - 1]!;
    fromHold[i] = held(nodes[i]!) ? 0 : (fromHold[i - 1] ?? Infinity) + step;
    fromFree[i] = nodes[i]!.normal === null ? 0 : (fromFree[i - 1] ?? Infinity) + step;
  }
  for (let i = n - 1; i >= 0; i--) {
    const step = i === n - 1 ? Infinity : along[i + 1]! - along[i]!;
    toHold[i] = held(nodes[i]!) ? 0 : (toHold[i + 1] ?? Infinity) + step;
    toFree[i] = nodes[i]!.normal === null ? 0 : (toFree[i + 1] ?? Infinity) + step;
  }

  // A frame carried along the Strand (parallel transport): the free Twist turns about the tangent in it.
  const tangents = nodes.map((_, i) => normalize(sub(nodes[Math.min(i + 1, n - 1)]!.position, nodes[Math.max(Math.min(i, n - 2), 0)]!.position)));
  const across: Vec3[] = [];
  for (let i = 0; i < n; i++) {
    const t = tangents[i]!;
    const wanted = across[i - 1] ?? perpendicular(t);
    const projected = sub(wanted, scale(t, dot(wanted, t)));
    across.push(length(projected) > 1e-6 ? normalize(projected) : perpendicular(t));
  }

  const amplitude = (sin(twist * SWING) / cos(twist * SWING)) * turn;
  // The draws: each Snake turn's side (roughly opposite the last, as on a branch), then the Corkscrew's Spin and phase.
  const turns = Math.ceil(along[n - 1]! / turn) + 1;
  const sides: number[] = [];
  let azimuth = random.range(0, Math.PI * 2);
  for (let k = 0; k < turns; k++) {
    if (k > 0) azimuth += Math.PI + random.range(-Math.PI / 2, Math.PI / 2);
    sides.push(azimuth);
  }
  const picked = random.next() < 0.5 ? 1 : -1;
  const spin = settings.spin === 'clockwise' ? 1 : settings.spin === 'counterclockwise' ? -1 : picked;
  const phase0 = random.range(0, Math.PI * 2);

  const twisted: boolean[] = [];
  const moved = nodes.map((node, i): StrandNode => {
    const s = along[i]!;
    const t = tangents[i]!;
    const normal = across[i]!;
    const binormal = cross(t, normal);
    const start = smoothstep(s / ramp);
    let offset: Vec3 = [0, 0, 0];
    if (node.normal === null) {
      const free = held(node) ? 0 : smoothstep(Math.min(fromHold[i]!, toHold[i]!) / ramp) * start;
      if (free > 0 && corkscrew) {
        // A helix round its course leaning Twist × 45° off it: radius tan(lean) × turn / 2π.
        const phase = phase0 + spin * 2 * Math.PI * (s / turn);
        offset = scale(add(scale(normal, cos(phase)), scale(binormal, sin(phase))), (amplitude / (2 * Math.PI)) * free);
      } else if (free > 0) {
        const k = Math.floor(s / turn);
        const side = add(scale(normal, cos(sides[k]!)), scale(binormal, sin(sides[k]!)));
        offset = scale(side, (amplitude / Math.PI) * sin(Math.PI * (s / turn - k)) * free);
      }
      twisted.push(free > 0);
    } else if (!corkscrew) {
      // Cling wins: a clinging Snake wanders sideways in the surface, turn by turn to alternate sides.
      const k = Math.floor(s / turn);
      const sideways = cross(node.normal, t);
      const size = length(sideways);
      const weight = start * smoothstep(Math.min(fromFree[i]!, toFree[i]!) / ramp);
      if (size > 1e-6 && weight > 0) offset = scale(sideways, ((k % 2 === 0 ? 1 : -1) * (amplitude / Math.PI) * sin(Math.PI * (s / turn - k)) * weight) / size);
      twisted.push(weight > 0);
    } else {
      twisted.push(false);
    }
    return { ...node, position: add(node.position, offset) };
  });
  return { strand: { ...strand, nodes: moved }, twisted };
}

/**
 * The nodes a Strand gets a ring at when swept with `perMetre` Sections per metre (absent = every node, one
 * Section per routing step): its first and last node, and in between as few nodes as keep every Section at most a Section's length. A
 * twisted node keeps the Sections its Twist needs (3 per Snake turn, 6 per Corkscrew turn).
 */
export function strandRings(drawn: DrawnStrand, perMetre: number | undefined, settings: TwistSettings): number[] | undefined {
  const { nodes } = drawn.strand;
  const twisting = (settings.twist ?? 0) > 0;
  if (perMetre === undefined && !twisting) return undefined;
  const section = perMetre === undefined ? STRAND_STEP : 1 / perMetre;
  const twistSection = 1 / ((settings.twists ?? DEFAULT_STRAND_TWISTS) * SECTIONS_PER_TURN[settings.twistStyle ?? 'snake']);
  const rings = [0];
  for (let i = 1; i < nodes.length; i++) {
    const last = rings[rings.length - 1]!;
    const wanted = drawn.twisted[i] || drawn.twisted[last] ? Math.min(section, twistSection) : section;
    // A ring here when the next node would make the Section longer than wanted.
    if (i === nodes.length - 1 || nodes[i + 1]!.distance - nodes[last]!.distance > wanted + 1e-9) rings.push(i);
  }
  return rings.length === nodes.length ? undefined : rings;
}
