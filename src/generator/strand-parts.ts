import { cos, sin } from '../math';
import type { ClimberDefinition } from '../definition';
import type { Random } from '../random';
import { flowerDirection, flowerGrowth, partNormal } from './flowers';
import { fruitDirection, fruitGrowth } from './fruit';
import type { StrandWood } from './habit';
import { STRAND_STEP } from './strands';
import type { GrowthWindow, SkeletonFlower, SkeletonFruit, Vec3 } from './types';
import { add, cross, lerp, normalize, perpendicular, scale, sub } from './vec';
import type { PartSway } from './wind';

/** How far round from straight out of the Host a Flower or Fruit on a clinging part may turn (radians), so it never points into the Host. */
const CLINGING_SPREAD = Math.PI * 0.4;

/** Flowers or Fruit placed along a Climber's Strands, with how each grows and sways. */
export interface StrandParts<P> {
  parts: P[];
  growth: GrowthWindow[];
  sway: PartSway[];
}

/** Where along a Strand a Flower or Fruit sits, and how it is turned. */
interface StrandSpot {
  id: string;
  strand: string;
  index: number;
  /** Fraction along the Strand (0 at its first node .. 1 at its tip). */
  attach: number;
  position: Vec3;
  tangent: Vec3;
  /** Unit direction around the Strand the part grows towards. */
  across: Vec3;
  /** The Growth window of the segment it sits on: it grows only once that segment is fully grown. */
  segment: GrowthWindow;
  sway: PartSway;
  r: Random;
}

/**
 * Spots along the adult part of every Strand (ADR 0026): past `adult` metres from the Rooting Point (the
 * Juvenile/adult split of the Reach), `count` per metre of Strand (one every 1/count metres, jittered; a spot
 * keeps its id when the Strand grows longer). Each spot draws from its own `random.fork(id)`, so the parts
 * never shift the Strands or leaves. On a clinging part it sits on the Strand's surface and turns out from
 * the Host; on a Curtain any way round.
 */
function adultSpots(wood: readonly StrandWood[], adult: number, count: number, random: Random): StrandSpot[] {
  if (!(count > 0)) return [];
  const out: StrandSpot[] = [];
  for (const { strand, radii, segments, sway, rides } of wood) {
    const nodes = strand.nodes;
    if (nodes.length < 2) continue;
    const first = nodes[0]!.distance;
    const last = nodes[nodes.length - 1]!.distance;
    if (last <= adult) continue;
    for (let i = Math.max(Math.floor((adult - first) * count) - 1, 0); ; i++) {
      const id = `${strand.id}/${i}`;
      const r = random.fork(id);
      const distance = first + (i + r.range(0.1, 0.9)) / count;
      if (distance >= last) break;
      if (distance < adult) continue;
      const segment = Math.min(Math.floor((distance - first) / STRAND_STEP), nodes.length - 2);
      const a = nodes[segment]!;
      const b = nodes[segment + 1]!;
      const f = Math.min(Math.max((distance - a.distance) / STRAND_STEP, 0), 1);
      const tangent = normalize(sub(b.position, a.position));
      const hostNormal = f < 0.5 ? (a.normal ?? b.normal) : (b.normal ?? a.normal);
      const radius = radii[segment]! + (radii[segment + 1]! - radii[segment]!) * f;
      // Riding a Host Tree (ADR 0025): it copies what its Strand's node copies.
      const ride = rides?.[f < 0.5 ? segment : segment + 1];
      const around = hostNormal ?? perpendicular(tangent);
      const side = normalize(cross(tangent, around));
      const azimuth = hostNormal ? r.range(-CLINGING_SPREAD, CLINGING_SPREAD) : r.range(0, Math.PI * 2);
      const across = add(scale(around, cos(azimuth)), scale(side, sin(azimuth)));
      out.push({
        id,
        strand: strand.id,
        index: i,
        attach: (distance - first) / Math.max(last - first, 1e-6),
        position: add(lerp(a.position, b.position, f), scale(across, radius)),
        tangent,
        across,
        segment: segments[segment]!,
        sway: { base: sway[segment]! + (sway[segment + 1]! - sway[segment]!) * f, gain: 0, flutter: false, ...(ride && { ride }) },
        r,
      });
    }
  }
  return out;
}

/** The Seed's colour variation: one tint for the whole Climber (from `random.fork('tint')`), plus a brightness per part. */
function tinter(definition: ClimberDefinition, random: Random): (r: Random) => Vec3 {
  const half = definition.variation.color / 2;
  const tintRandom = random.fork('tint');
  const plantTint = [0, 1, 2].map(() => tintRandom.range(-half, half));
  return (r) => {
    const brightness = r.range(-half, half);
    return plantTint.map((c) => 1 + c + brightness) as Vec3;
  };
}

/** Metres from the Rooting Point where a Climber's Strands turn adult (Juvenile/adult split of its Reach). */
const adultFrom = (definition: ClimberDefinition, reach: number) => definition.climber.adultFrom * reach;

/**
 * A Climber's Flowers (ADR 0026): `flowers.count` per metre of adult Strand, posed by their Flower Type and
 * grown from Flowering Growth, never before their segment of Strand is fully grown. `random` is the
 * Generator's `fork('flowers')`.
 */
export function strandFlowers(definition: ClimberDefinition, seed: number, wood: readonly StrandWood[], reach: number, random: Random): StrandParts<SkeletonFlower> {
  const { flowers } = definition;
  if (!flowers) return { parts: [], growth: [], sway: [] };
  const tint = tinter(definition, random);
  const spots = adultSpots(wood, adultFrom(definition, reach), flowers.count, random);
  const parts = spots.map(({ id, strand, index, attach, position, tangent, across, r }): SkeletonFlower => {
    const direction = flowerDirection(flowers.type, tangent, across, r);
    const size = flowers.size * (1 + r.range(-flowers.sizeVariation, flowers.sizeVariation));
    return { id, branch: strand, index, attach, position, direction, normal: partNormal(direction), size, tint: tint(r) };
  });
  const growth = parts.map((f, i) => flowerGrowth(seed, [f], new Map([[f.branch, spots[i]!.segment]]), flowers.floweringGrowth)[0]!);
  return { parts, growth, sway: spots.map((s) => s.sway) };
}

/**
 * A Climber's Fruit (ADR 0006): `fruit.count` per metre of adult Strand, hanging by `fruit.hang`, grown in the
 * last part of Growth and never before their segment of Strand is fully grown. `random` is the Generator's
 * `fork('fruit')`.
 */
export function strandFruit(definition: ClimberDefinition, seed: number, wood: readonly StrandWood[], reach: number, random: Random): StrandParts<SkeletonFruit> {
  const { fruit } = definition;
  if (!fruit) return { parts: [], growth: [], sway: [] };
  const tint = tinter(definition, random);
  const spots = adultSpots(wood, adultFrom(definition, reach), fruit.count, random);
  const parts = spots.map(({ id, strand, index, attach, position, tangent, across, r }): SkeletonFruit => {
    const direction = fruitDirection(tangent, across, fruit.hang);
    const size = fruit.size * (1 + r.range(-fruit.sizeVariation, fruit.sizeVariation));
    return { id, branch: strand, index, attach, position, direction, normal: partNormal(direction), size, tint: tint(r) };
  });
  const growth = parts.map((f, i) => fruitGrowth(seed, [f], new Map([[f.branch, spots[i]!.segment]]))[0]!);
  return { parts, growth, sway: spots.map((s) => s.sway) };
}
