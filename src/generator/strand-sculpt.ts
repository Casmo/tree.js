import type { ClimberMoveSculpt, ClimberSculpt } from '../definition';
import { eulerXYZ } from './sculpt';
import type { ClimberStrand, StrandNode, Vec3 } from './types';
import { add, scale, sub } from './vec';

/** How far a Sculpt's point may lie past a Strand's last node and still be on it, metres (rounding only). */
const EPSILON = 1e-9;

/** The Strands after the Climber Sculpt pass, and what it leaves for dressing them. */
export interface SculptedStrands {
  strands: ClimberStrand[];
  /** The leaf coverage (0..1) the Leaves Sculpts set at a place on a Strand (a distance from the Rooting Point); 1 where none applies. */
  coverage: (strand: string, distance: number) => number;
  /** Indices into the Habit Block's `sculpts` of this Seed's Sculpts that do not act on this routing (Dormant Sculpts). */
  dormant: number[];
}

/**
 * The Climber Sculpt pass (ADR 0031): a pure function of a routing's Strands and the Sculpts, run after every
 * routing and per-Strand replay and before the Strands are dressed, so a Re-route reapplies the Sculpts to the
 * new Strand shapes and a settled Climber equals a fresh one.
 *
 * Only the Sculpts made on `seed` apply, in Definition order, each on the Strands the earlier ones left. A
 * Sculpt addresses a Strand id and a distance along the Strand from its start; where that point does not exist
 * (the Strand is shorter, or gone) it is Dormant: it does nothing and acts again once the Strand reaches it.
 */
export function sculptStrands(strands: ClimberStrand[], sculpts: readonly ClimberSculpt[], seed: number): SculptedStrands {
  let out = strands;
  const dormant: number[] = [];
  const painted: { strand: string; at: number; sides: Set<string>; coverage: number }[] = [];
  sculpts.forEach((sculpt, index) => {
    if (sculpt.seed !== seed) return;
    const strand = out.find((s) => s.id === sculpt.strand);
    const at = strand && pointOf(strand, sculpt.distance);
    if (strand === undefined || at === null || at === undefined) {
      dormant.push(index);
      return;
    }
    if (sculpt.action === 'cut') out = cut(out, strand, at);
    else if (sculpt.action === 'move') {
      const moved = move(out, strand, at, sculpt);
      if (moved) out = moved;
      else dormant.push(index);
    }
    else if (sculpt.action === 'leaves') {
      const sides = new Set(out.filter((s) => growsPast(s, strand, at)).map((s) => s.id));
      painted.push({ strand: strand.id, at, sides, coverage: sculpt.coverage });
    }
  });
  // The last paint that covers a place wins there.
  const coverage = (strand: string, distance: number) => {
    let value = 1;
    for (const p of painted) if ((p.strand === strand && distance >= p.at - EPSILON) || p.sides.has(strand)) value = p.coverage;
    return value;
  };
  return { strands: out, coverage, dormant };
}

/** A Sculpt's point on a Strand as a distance from the Rooting Point (as the nodes count it); null when the Strand does not reach it. */
function pointOf(strand: ClimberStrand, distance: number): number | null {
  const first = strand.nodes[0]!.distance;
  const last = strand.nodes[strand.nodes.length - 1]!.distance;
  return first + distance <= last + EPSILON ? first + distance : null;
}

/** True for a Side Strand of `strand` that branches off at or past `at` (a distance from the Rooting Point). */
const growsPast = (side: ClimberStrand, strand: ClimberStrand, at: number) => side.parent === strand.id && side.nodes[0]!.distance >= at - EPSILON;

/** Cut: the Strand keeps its nodes before the point (none left, or one: it is gone), its Side Strands past it go. */
function cut(strands: ClimberStrand[], strand: ClimberStrand, at: number): ClimberStrand[] {
  const nodes = strand.nodes.filter((node) => node.distance <= at + EPSILON);
  const out: ClimberStrand[] = [];
  for (const s of strands) {
    if (growsPast(s, strand, at)) continue;
    if (s !== strand) out.push(s);
    else if (nodes.length >= 2) out.push({ ...strand, nodes });
  }
  return out;
}

/** True where a Strand holds on: it clings to the Host, or is tied in or wound on (no free length). Free parts sway. */
const holds = (node: StrandNode) => node.normal !== null || node.free === 0;

/**
 * Move: rotates and scales the free part at the point about its last cling (lengths along it stay, so it
 * grows and sways as before), with the Side Strands growing off that part. Cling wins: null (Dormant) when
 * the point clings, or anything that would move holds on (the part clings again further on, or one of its
 * Side Strands does).
 */
function move(strands: ClimberStrand[], strand: ClimberStrand, at: number, sculpt: ClimberMoveSculpt): ClimberStrand[] | null {
  const { nodes } = strand;
  const point = nodes.findIndex((node) => node.distance >= at - EPSILON);
  if (holds(nodes[point]!)) return null;
  // Its last cling: the node before the free part (a Side Strand free from its start turns about its first node).
  let pivot = point;
  while (pivot > 0 && !holds(nodes[pivot - 1]!)) pivot--;
  pivot = Math.max(pivot - 1, 0);
  if (nodes.slice(pivot + 1).some(holds)) return null;
  const from = nodes[pivot]!.distance;
  const sides = strands.filter((s) => s.parent === strand.id && s.nodes[0]!.distance > from + EPSILON);
  // A Side Strand's first node is its Leader's.
  if (sides.some((side) => side.nodes.slice(1).some(holds))) return null;
  const base = nodes[pivot]!.position;
  const rotate = eulerXYZ(sculpt.rotation);
  const place = (p: Vec3) => add(base, rotate(scale(sub(p, base), sculpt.scale)));
  const turn = (node: StrandNode): StrandNode => ({ ...node, position: place(node.position), heading: rotate(node.heading) });
  return strands.map((s) => {
    if (s === strand) return { ...s, nodes: nodes.map((node, k) => (k > pivot ? turn(node) : node)) };
    return sides.includes(s) ? { ...s, nodes: s.nodes.map(turn) } : s;
  });
}
