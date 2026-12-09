import type { HostSurface, RideSample } from './host-surface';
import { STRAND_STEP } from './strands';
import type { ClimberStrand } from './types';

/**
 * What every node of every Strand copies from the Host Tree the Climber Rides (ADR 0025), parallel to the
 * Strands' nodes; null where a node rides nothing (on a wall, on the ground, or with no Tree in the Host).
 *
 * A clinging node copies the Tree's Wind and Growth at the surface it clings to (when that is the Tree's
 * wood, within `reach` metres). A free node (a Curtain) hangs from where its Strand last clung, so it copies
 * that node's: it rides its branch and only adds its own looser sway. A Side Strand starts on its Leader's node.
 */
export function strandRides(strands: readonly ClimberStrand[], host: HostSurface | undefined, reach: number): (RideSample | null)[][] {
  const ride = host?.ride?.bind(host);
  if (!ride) return strands.map((strand) => strand.nodes.map(() => null));
  const byStrand = new Map<string, (RideSample | null)[]>();
  return strands.map((strand) => {
    const parent = strand.parent === null ? undefined : byStrand.get(strand.parent);
    const rides: (RideSample | null)[] = [];
    strand.nodes.forEach((node, i) => {
      if (node.normal) rides.push(ride(node.position, reach));
      else if (i > 0) rides.push(rides[i - 1]!);
      else rides.push(parent?.[Math.round(node.distance / STRAND_STEP)] ?? null);
    });
    byStrand.set(strand.id, rides);
    return rides;
  });
}
