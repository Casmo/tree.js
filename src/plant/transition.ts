import type { ClimberLevel, GeometryBuffers, PlantPart } from '../generator';

/** The Plant parts a Re-route transition plays on. */
export const TRANSITION_PARTS: readonly PlantPart[] = ['wood', 'leaves', 'fruit', 'flowers'];

/**
 * A Re-route transition's geometry (ADR 0030): the old routing's parts (`outgoing`) and the new one's
 * (`incoming`), each with an `aReroute` attribute (vec3: a window and which transition uniform drives it) that
 * the Growth reveal multiplies in. Outgoing parts that are kept stay; the cut ones shrink back to their cut
 * point, tips first, as the shrink uniform goes 1 → 0. Incoming parts grow out from their cut point as the
 * grow uniform goes 0 → 1; their kept parts stay hidden (the outgoing ones show them) until the transition
 * ends and the plain new geometry takes over.
 */
export interface Transition {
  outgoing: Record<PlantPart, GeometryBuffers>;
  incoming: Record<PlantPart, GeometryBuffers>;
}

/** `aReroute` of a part that always shows (an outgoing kept part) and of one hidden all through (an incoming kept part). */
const SHOWN = [-2, -1, 0] as const;
const HIDDEN = [2, 3, 1] as const;
/** Which uniform drives a window: the shrink one (1 → 0) or the grow one (0 → 1). */
const SHRINK = 0;
const GROW = 1;

/**
 * The transition from `before` to `after`. `replayed` maps a Strand id to the Growth at which it was cut
 * (see `ClimberBuild.replayed`); Strands of `before` that `after` lacks shrink back whole.
 */
export function transitionBuffers(before: ClimberLevel, after: ClimberLevel, replayed: Readonly<Record<string, number>>): Transition {
  const kept = new Set(after.data.skeleton.strands.map((s) => s.id));
  const outCuts = before.data.skeleton.strands.map((s) => (kept.has(s.id) ? replayed[s.id] : -Infinity));
  const inCuts = after.data.skeleton.strands.map((s) => replayed[s.id]);
  const outgoing = {} as Record<PlantPart, GeometryBuffers>;
  const incoming = {} as Record<PlantPart, GeometryBuffers>;
  for (const part of TRANSITION_PARTS) {
    outgoing[part] = withReroute(before, part, outCuts, SHRINK);
    incoming[part] = withReroute(after, part, inCuts, GROW);
  }
  return { outgoing, incoming };
}

/** A part's buffers with `aReroute` added: per vertex by its Strand's cut (undefined = kept whole). */
function withReroute(level: ClimberLevel, part: PlantPart, cuts: readonly (number | undefined)[], which: number): GeometryBuffers {
  const buffers = level.data[part];
  const count = buffers.positions.length / 3;
  // Each vertex's Strand, from the Strand chunks of the index buffer.
  const owner = new Int32Array(count).fill(-1);
  level.chunks[part].forEach((ranges, s) => {
    for (const { start, count: n } of ranges) for (let i = start; i < start + n; i++) owner[buffers.indices[i]!] = s;
  });
  // A leaf's place on its Strand is its twig's window; every other part's is its own.
  const window = buffers.attributes.aTwigGrowth ?? buffers.attributes.aGrowth;
  const reroute = new Float32Array(count * 3);
  const cutOf = (v: number) => {
    const s = owner[v]!;
    return s < 0 ? undefined : cuts[s];
  };
  // A Strand cut whole (gone from the new routing) is cut at its own start.
  const firsts = new Map<number, number>();
  for (let v = 0; v < count; v++) {
    const s = owner[v]!;
    if (s >= 0 && cuts[s] === -Infinity) firsts.set(s, Math.min(firsts.get(s) ?? Infinity, window ? window.array[v * window.itemSize]! : 0));
  }
  const cutAt = (v: number) => {
    const cut = cutOf(v);
    return cut === -Infinity ? firsts.get(owner[v]!)! : cut;
  };
  const changed = (v: number) => {
    const cut = cutAt(v);
    return cut !== undefined && window !== undefined && window.array[v * window.itemSize]! >= cut - 1e-6;
  };
  let span = 1e-3;
  for (let v = 0; v < count; v++) if (changed(v)) span = Math.max(span, window!.array[v * window!.itemSize + 1]! - cutAt(v)!);
  for (let v = 0; v < count; v++) {
    if (!changed(v)) {
      reroute.set(which === SHRINK ? SHOWN : HIDDEN, v * 3);
      continue;
    }
    const cut = cutAt(v)!;
    const start = window!.array[v * window!.itemSize]!;
    const end = window!.array[v * window!.itemSize + 1]!;
    reroute.set([(start - cut) / span, (end - cut) / span, which], v * 3);
  }
  return { ...buffers, attributes: { ...buffers.attributes, aReroute: { array: reroute, itemSize: 3 } } };
}
