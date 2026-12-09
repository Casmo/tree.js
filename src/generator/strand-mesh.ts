import { cos, sin } from '../math';
import type { PartSeason } from '../season/profile';
import { createAttributes, writePart, type PartInfo } from './attributes';
import type { StrandWood } from './habit';
import type { GeometryBuffers, Vec3 } from './types';
import { add, cross, dot, length, normalize, perpendicular, scale, sub } from './vec';

/** UV v per metre along a Strand (its bark texture repeats every 1 / this metres). */
const UV_PER_METRE = 4;

/**
 * Sweeps a Climber's Strand as one short tube per segment (ADR 0029). Each segment is its own part:
 * its rings pivot at the segment's start node (`aOrigin`) and grow over its own window (`aGrowth`), so as
 * Growth rises the tip extends along the Host one segment after the next, tapering where it is still
 * growing, and is never scaled about the Rooting Point. Not-yet-grown segments collapse to a point.
 * A clinging node's rings are turned by the Host normal, so the tube does not roll along the surface.
 * With `rings` (the Style's Sections per metre) a Section spans several segments and grows over all their windows.
 */
export function sweepStrand({ strand, sides, radii, segments, sway, rides, rings }: StrandWood, random: number, season: PartSeason): GeometryBuffers {
  const { nodes, level } = strand;
  // A Section spans the segments between two rings (the Style's Sections per metre); without rings, every node has one.
  const kept = rings ?? nodes.map((_, n) => n);
  const frames = strandFrames(kept.map((n) => nodes[n]!.position), kept.map((n) => nodes[n]!.normal));
  const count = Math.max(kept.length - 1, 0);
  const ringSize = sides + 1;
  const vertexCount = count * 2 * ringSize;
  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);
  const indices = new Uint32Array(count * sides * 6);
  const attributes = createAttributes(vertexCount);
  let v = 0;
  let i = 0;
  for (let k = 0; k < count; k++) {
    const [from, to] = [kept[k]!, kept[k + 1]!];
    const part: PartInfo = {
      level,
      attach: 0,
      random,
      origin: nodes[from]!.position,
      season,
      growth: from + 1 === to ? segments[from]! : { start: segments[from]!.start, end: segments[to - 1]!.end },
      sway: { base: sway[from]!, gain: sway[to]! - sway[from]!, flutter: false },
    };
    const first = v;
    for (const [end, r] of [[0, k], [1, k + 1]] as const) {
      const n = kept[r]!;
      // Each end rides (ADR 0025) what its own node copies from the Host Tree.
      const ride = rides?.[n];
      const info = ride ? { ...part, sway: { ...part.sway!, ride } } : part;
      const { normal, binormal } = frames[r]!;
      const centre = nodes[n]!.position;
      const radius = radii[n]!;
      for (let s = 0; s <= sides; s++) {
        const angle = ((s % sides) / sides) * Math.PI * 2;
        const radial = add(scale(normal, cos(angle)), scale(binormal, sin(angle)));
        positions.set(add(centre, scale(radial, radius)), v * 3);
        normals.set(radial, v * 3);
        uvs.set([s / sides, nodes[n]!.distance * UV_PER_METRE], v * 2);
        writePart(attributes, v, info, end, radius);
        v++;
      }
    }
    for (let s = 0; s < sides; s++) {
      const a = first + s;
      const c = a + ringSize;
      indices.set([a, a + 1, c, a + 1, c + 1, c], i);
      i += 6;
    }
  }
  return { positions, normals, uvs, indices, attributes };
}

/**
 * One frame per node: the tangent along the Strand, and a cross-section `normal` that is the Host normal
 * where the node clings (made perpendicular to the tangent) and parallel-transported where it hangs free.
 */
function strandFrames(points: Vec3[], hostNormals: (Vec3 | null)[]): { tangent: Vec3; normal: Vec3; binormal: Vec3 }[] {
  const n = points.length;
  const segment = (i: number): Vec3 => normalize(sub(points[Math.min(i + 1, n - 1)]!, points[Math.max(Math.min(i, n - 2), 0)]!));
  const frames: { tangent: Vec3; normal: Vec3; binormal: Vec3 }[] = [];
  for (let i = 0; i < n; i++) {
    const tangent = i === 0 || i === n - 1 ? segment(Math.min(i, n - 2)) : normalize(add(segment(i - 1), segment(i)));
    const wanted = hostNormals[i] ?? frames[i - 1]?.normal ?? perpendicular(tangent);
    let normal = sub(wanted, scale(tangent, dot(wanted, tangent)));
    if (length(normal) < 1e-6) normal = perpendicular(tangent);
    normal = normalize(normal);
    frames.push({ tangent, normal, binormal: cross(tangent, normal) });
  }
  return frames;
}
