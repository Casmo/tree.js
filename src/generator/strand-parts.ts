import { DEFAULT_FLOWERING_GROWTH, type ClimberDefinition } from '../definition';
import { cos, sin } from '../math';
import { createRandom } from '../random';
import { flowerGrowth, FLOWER_POSE } from './flowers';
import { fruitGrowth } from './fruit';
import type { StrandWood } from './habit';
import type { GrowthWindow, SkeletonFruit, Vec3 } from './types';
import { add, cross, dot, length, lerp, normalize, perpendicular, scale, sub } from './vec';
import type { PartSway } from './wind';

const DEG = Math.PI / 180;
const DOWN: Vec3 = [0, -1, 0];
/** Angle between a Strand and a Fruit or Flower that leaves it sideways, degrees. */
const TILT = 60;
/** How far a Flower that faces out turns up (0 = out .. 1 = straight up), a range the Seed picks in. */
const FACE_UP: [number, number] = [0.15, 0.6];
/** How far a hanging or standing Flower leans off the vertical (a fraction, from the Seed). */
const LEAN = 0.12;

/** Flowers or Fruit placed on a Climber's Strands, with how each grows and sways. */
export interface StrandParts {
  parts: SkeletonFruit[];
  growth: GrowthWindow[];
  sway: PartSway[];
}

/**
 * Places a Climber's Flowers or Fruit on the adult part of its Strands (past `adultFrom` of the Reach from
 * the Rooting Point, where a Climber flowers), `count` per metre of adult Strand (a fraction = a chance of one
 * more), each drawing from its own `fork(<strand>/<index>)`. Flowers are posed by their Flower Type (a raceme
 * hangs), Fruit hangs by its Hang. Each grows once the Strand has grown past it (and from Flowering Growth,
 * or late in Growth for Fruit), and sways with the Strand where it sits.
 */
export function placeOnStrands(kind: 'flowers' | 'fruit', definition: ClimberDefinition, wood: StrandWood[], reach: number, seed: number): StrandParts {
  const block = kind === 'flowers' ? definition.flowers : definition.fruit;
  if (!block || block.count === 0) return { parts: [], growth: [], sway: [] };
  const random = createRandom(seed).fork(kind);
  const tintRandom = random.fork('tint');
  const half = definition.variation.color / 2;
  const plantTint = [0, 1, 2].map(() => tintRandom.range(-half, half));
  const adultFrom = definition.climber.adultFrom * reach;
  const parts: SkeletonFruit[] = [];
  const windows = new Map<string, GrowthWindow>();
  const sway: PartSway[] = [];
  for (const part of wood) {
    const { nodes } = part.strand;
    if (nodes.length < 2) continue;
    const first = nodes[0]!.distance;
    const last = nodes[nodes.length - 1]!.distance;
    const from = Math.max(adultFrom, first);
    if (last <= from) continue;
    const metres = last - from;
    const expected = block.count * metres;
    const whole = Math.floor(expected);
    const count = whole + (random.fork(`${part.strand.id}/chance`).next() < expected - whole ? 1 : 0);
    for (let i = 0; i < count; i++) {
      const id = `${part.strand.id}/${i}`;
      const r = random.fork(id);
      const distance = from + (metres * (i + r.range(0.1, 0.9))) / count;
      let k = 0;
      while (k < nodes.length - 2 && nodes[k + 1]!.distance < distance) k++;
      const a = nodes[k]!;
      const b = nodes[k + 1]!;
      const f = Math.min(Math.max((distance - a.distance) / Math.max(b.distance - a.distance, 1e-9), 0), 1);
      const tangent = normalize(sub(b.position, a.position));
      const azimuth = r.range(0, Math.PI * 2);
      const side = perpendicular(tangent);
      const across = add(scale(side, cos(azimuth)), scale(cross(tangent, side), sin(azimuth)));
      const outward = normalize(add(scale(tangent, cos(TILT * DEG)), scale(across, sin(TILT * DEG))));
      let direction: Vec3;
      if (kind === 'fruit') {
        const hanging = lerp(outward, DOWN, definition.fruit!.hang);
        direction = length(hanging) > 1e-3 ? normalize(hanging) : across;
      } else {
        const pose = FLOWER_POSE[definition.flowers!.type];
        if (pose === 'face') {
          const level: Vec3 = [outward[0], Math.max(outward[1], 0), outward[2]];
          const facing: Vec3 = length(level) > 1e-3 ? normalize(level) : [1, 0, 0];
          const up = r.range(FACE_UP[0], FACE_UP[1]);
          direction = normalize(add(scale(facing, 1 - up), [0, up, 0]));
        } else {
          direction = normalize(add(pose === 'hang' ? DOWN : [0, 1, 0], scale(across, r.range(0, LEAN))));
        }
      }
      const side0 = cross(direction, [0, 1, 0]);
      const normal = dot(side0, side0) > 1e-6 ? normalize(cross(normalize(side0), direction)) : perpendicular(direction);
      const size = block.size * (1 + r.range(-block.sizeVariation, block.sizeVariation));
      const brightness = r.range(-half, half);
      parts.push({
        id,
        branch: part.strand.id,
        index: i,
        attach: (distance - first) / Math.max(last - first, 1e-6),
        position: add(lerp(a.position, b.position, f), scale(across, part.radii[k]!)),
        direction,
        normal,
        size,
        tint: plantTint.map((c) => 1 + c + brightness) as Vec3,
      });
      windows.set(id, part.segments[k]!);
      sway.push({ base: part.sway[k]! + (part.sway[k + 1]! - part.sway[k]!) * f, gain: 0, flutter: false });
    }
  }
  // Each grows once the Strand segment it sits on has grown (keyed by its own id).
  const byId = parts.map((p) => ({ ...p, branch: p.id }));
  const growth = kind === 'flowers' ? flowerGrowth(seed, byId, windows, definition.flowers!.floweringGrowth ?? DEFAULT_FLOWERING_GROWTH) : fruitGrowth(seed, byId, windows);
  return { parts, growth, sway };
}
