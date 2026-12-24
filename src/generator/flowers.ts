import { cos, sin } from '../math';
import { DEFAULT_FLOWERING_GROWTH, type FlowerType, type PlantDefinition, type VariationDefinition } from '../definition';
import { flowerSeasonAttribute } from '../season/profile';
import type { Random } from '../random';
import { seedRandom } from '../random';
import { emptyGeometry } from './fruit';
import { branchFrames, sampleBranch } from './frames';
import { solidGeometry, type SolidTemplate } from './leaf-shapes';
import type { GeometryBuffers, GrowthWindow, SkeletonBranch, SkeletonFlower, Vec3 } from './types';
import { NO_SWAY, type PartSway } from './wind';
import { add, cross, DEG, dot, length, normalize, perpendicular, scale } from './vec';

/** Angle between twig and a Flower that faces out, before it turns up, degrees. */
const FLOWER_TILT = 60;
/** How far a Flower that faces out turns up (0 = out .. 1 = straight up), a range the Seed picks in. */
const FACE_UP: [number, number] = [0.15, 0.6];
/** How far a hanging or standing Flower leans off the vertical (a fraction, from the Seed). */
const LEAN = 0.12;
/** Flowers growing on the outer part of their twig: from this fraction of the twig length to its tip, per Flower Type. */
const FLOWER_START: Record<FlowerType, number> = { blossom: 0.3, cup: 0.5, umbel: 0.6, raceme: 0.4, spike: 0.7, head: 0.8 };
/** Each Flower starts to grow up to this much Growth after Flowering Growth (from the Seed). */
const FLOWER_GROWTH_JITTER = 0.05;

/** How each Flower Type is posed (ADR 0026): blossom, cup and umbel face out or up, raceme hangs, spike and head stand. */
const POSE: Record<FlowerType, 'face' | 'hang' | 'stand'> = { blossom: 'face', cup: 'face', umbel: 'face', raceme: 'hang', spike: 'stand', head: 'stand' };

/**
 * Places Flowers on the outermost branches, those of level `outermost` (the trunk if there are no branch levels),
 * `flowers.count` per branch (a fraction = a chance of one more), posed by their Flower Type. `random` is the
 * Generator's `fork('flowers')`: each Flower draws from its own `random.fork(flowerId)`, so Flowers never shift
 * the branches, leaves or Fruit (ADR 0026).
 */
export function placeFlowers(definition: PlantDefinition, branches: SkeletonBranch[], outermost: number, random: Random): SkeletonFlower[] {
  const { flowers } = definition;
  if (!flowers || flowers.count === 0) return [];
  const half = definition.variation.color / 2;
  const tintRandom = random.fork('tint');
  const plantTint = [0, 1, 2].map(() => tintRandom.range(-half, half));
  const start = FLOWER_START[flowers.type];

  const whole = Math.floor(flowers.count);
  const chance = flowers.count - whole;
  const out: SkeletonFlower[] = [];
  for (const branch of branches) {
    if (branch.level !== outermost) continue;
    const count = whole + (chance > 0 && random.fork(`${branch.path}/chance`).next() < chance ? 1 : 0);
    if (count === 0) continue;
    const frames = branchFrames(branch);
    for (let i = 0; i < count; i++) {
      const id = `${branch.path}/${i}`;
      const r = random.fork(id);
      const t = start + ((1 - start) * (i + r.range(0.1, 0.9))) / count;
      const at = sampleBranch(branch, frames, t);
      const azimuth = r.range(0, Math.PI * 2);
      const across = add(scale(at.normal, cos(azimuth)), scale(at.binormal, sin(azimuth)));
      const direction = flowerDirection(flowers.type, at.tangent, across, r);
      const size = flowers.size * (1 + r.range(-flowers.sizeVariation, flowers.sizeVariation));
      const brightness = r.range(-half, half);
      const tint = plantTint.map((c) => 1 + c + brightness) as Vec3;
      out.push({ id, branch: branch.path, index: i, attach: t, position: at.position, direction, normal: partNormal(direction), size, tint });
    }
  }
  return out;
}

/**
 * The direction a Flower of `type` grows in from a twig running along `tangent`, `across` being the unit
 * direction around the twig it sits on: blossom, cup and umbel face out from the twig (never down), turned up
 * by a Seed-picked amount; a raceme hangs and a spike or head stands, leaning a little towards `across`.
 */
export function flowerDirection(type: FlowerType, tangent: Vec3, across: Vec3, r: Random): Vec3 {
  const pose = POSE[type];
  if (pose === 'face') {
    const tilt = FLOWER_TILT * DEG;
    const outward = add(scale(tangent, cos(tilt)), scale(across, sin(tilt)));
    const level: Vec3 = [outward[0], Math.max(outward[1], 0), outward[2]];
    const facing: Vec3 = length(level) > 1e-3 ? normalize(level) : [1, 0, 0];
    const up = r.range(FACE_UP[0], FACE_UP[1]);
    return normalize(add(scale(facing, 1 - up), [0, up, 0]));
  }
  const vertical: Vec3 = pose === 'hang' ? [0, -1, 0] : [0, 1, 0];
  return normalize(add(vertical, scale(across, r.range(0, LEAN))));
}

/** A unit vector perpendicular to a Flower's or Fruit's `direction` that orients its shape (level where it can be). */
export function partNormal(direction: Vec3): Vec3 {
  const side0 = cross(direction, [0, 1, 0]);
  return dot(side0, side0) > 1e-6 ? normalize(cross(normalize(side0), direction)) : perpendicular(direction);
}

/**
 * When each Flower grows: from Flowering Growth (plus a little per Flower, from the Seed) and never before its
 * twig is fully grown, so a young Plant bears none. Computed apart from the other parts' timing, so Flowers
 * never shift the Growth of wood, leaves or Fruit.
 */
export function flowerGrowth(
  seed: number,
  flowers: SkeletonFlower[],
  twigGrowth: ReadonlyMap<string, GrowthWindow>,
  floweringGrowth = DEFAULT_FLOWERING_GROWTH,
): GrowthWindow[] {
  return flowers.map((f) => {
    const from = floweringGrowth + seedRandom(seed, `growth/flower/${f.id}`) * FLOWER_GROWTH_JITTER;
    return { start: Math.min(Math.max(from, twigGrowth.get(f.branch)?.end ?? 0), 1), end: 1 };
  });
}

/**
 * Flower geometry: one small solid per Flower from its Flower Type's template, standing on its attachment
 * point. Vertex colours carry the Seed's tint; `aSeason` = (timing shift, Flower rank, 0). It sways with its
 * twig at the attachment point (no leaf flutter); a raceme also swings like a pendulum (`aWind.z` from 0 at
 * its stalk to −1 at its tip). `coarse` (the Light Detail Level): one vertex per petal around, so no petal
 * dips, about a third to half of the triangles.
 */
export function flowerGeometry(
  flowers: SkeletonFlower[],
  type: FlowerType,
  level: number,
  seed: number,
  variation: Pick<VariationDefinition, 'season'>,
  growth: GrowthWindow[],
  sway: readonly PartSway[],
  coarse = false,
): GeometryBuffers {
  if (flowers.length === 0) return emptyGeometry();
  const pendulum = type === 'raceme';
  return solidGeometry(flowerTemplate(type, coarse), flowers, (f, i) => {
    const twig = sway[i] ?? NO_SWAY;
    return {
      level,
      attach: f.attach,
      random: seedRandom(seed, `flower/${f.id}`),
      origin: f.position,
      season: flowerSeasonAttribute(seed, variation, f.id),
      growth: growth[i] ?? { start: 0, end: 0 },
      sway: { ...twig, pendulum },
    };
  });
}

// --- Flower Type templates: closed solids in units of the Flower size, z = 0 at the twig .. the far end.

interface FlowerShape {
  /** Profile rings (z, radius) from the stalk outward. */
  rings: [number, number][];
  /** z of the closing points at the stalk and at the far end. */
  ends: [number, number];
  /** Petals (or florets) around: the radius dips between them. */
  petals: number;
  /** How deep the radius dips between petals (0..1). */
  depth: number;
  sides: number;
  /** Half a side per ring staggers the florets (racemes, spikes, heads). */
  twist?: number;
}

const SHAPES: Record<FlowerType, FlowerShape> = {
  // A flat five-petalled dish, its face a little hollow.
  blossom: { rings: [[0.04, 0.18], [0.1, 0.5]], ends: [0, 0.05], petals: 5, depth: 0.45, sides: 15 },
  // A deep bowl of five petals.
  cup: { rings: [[0.08, 0.25], [0.3, 0.42], [0.5, 0.5]], ends: [0, 0.32], petals: 5, depth: 0.2, sides: 15 },
  // A dome of small florets.
  umbel: { rings: [[0.1, 0.3], [0.3, 0.48], [0.5, 0.42]], ends: [0, 0.6], petals: 7, depth: 0.25, sides: 14, twist: 0.5 },
  // A long, tapering cluster of florets (its length is the size).
  raceme: { rings: [[0.05, 0.12], [0.25, 0.17], [0.45, 0.16], [0.65, 0.13], [0.85, 0.08]], ends: [0, 1], petals: 4, depth: 0.35, sides: 8, twist: 0.5 },
  // A narrow upright column of florets.
  spike: { rings: [[0.1, 0.08], [0.3, 0.11], [0.55, 0.11], [0.8, 0.08]], ends: [0, 1], petals: 4, depth: 0.3, sides: 8, twist: 0.5 },
  // A big round ball of florets.
  head: { rings: [[0.1, 0.28], [0.3, 0.46], [0.55, 0.5], [0.8, 0.4]], ends: [0, 0.98], petals: 9, depth: 0.12, sides: 18, twist: 0.5 },
};

const templates = new Map<string, SolidTemplate>();

/** The template of a Flower Type (coarse: one vertex per petal around, at least 3), cached. */
function flowerTemplate(type: FlowerType, coarse = false): SolidTemplate {
  const key = coarse ? `${type} coarse` : type;
  let template = templates.get(key);
  if (!template) {
    const shape = SHAPES[type];
    template = petalLathe(coarse ? { ...shape, sides: Math.max(3, shape.petals) } : shape);
    templates.set(key, template);
  }
  return template;
}

/**
 * A solid of revolution around z whose radius dips between `petals`: rings of `sides` vertices, closed by a
 * point at each end. Normals follow the profile (so a flat dish faces along z, not sideways). The triangles are
 * wound outward here, not by `orient`: the rim of a flat dish has one normal for both its sides, which says
 * nothing about which side a triangle is on.
 */
function petalLathe({ rings, ends, petals, depth, sides, twist = 0 }: FlowerShape): SolidTemplate {
  const positions: Vec3[] = [[0, 0, ends[0]], [0, 0, ends[1]]];
  const normals: Vec3[] = [[0, 0, -1], [0, 0, 1]];
  const triangles: [number, number, number][] = [];
  const profile: [number, number][] = [[0, ends[0]], ...rings.map(([z, r]): [number, number] => [r, z]), [0, ends[1]]];
  rings.forEach(([z, r], ring) => {
    // Profile slope at this ring (radius, z), from its neighbours: the outward normal is (dz, −dr).
    const [r0, z0] = profile[ring]!;
    const [r1, z1] = profile[ring + 2]!;
    const [dr, dz] = [r1 - r0, z1 - z0];
    for (let s = 0; s < sides; s++) {
      const angle = ((s + ring * twist) / sides) * Math.PI * 2;
      const radial: Vec3 = [cos(angle), sin(angle), 0];
      const dip = 1 - depth * (1 - Math.abs(cos((petals * angle) / 2)));
      positions.push([radial[0] * r * dip, radial[1] * r * dip, z]);
      normals.push(normalize([radial[0] * dz, radial[1] * dz, -dr]));
    }
  });
  const at = (ring: number, s: number) => 2 + ring * sides + (s % sides);
  for (let s = 0; s < sides; s++) {
    triangles.push([0, at(0, s + 1), at(0, s)]);
    for (let ring = 0; ring < rings.length - 1; ring++) {
      triangles.push([at(ring, s), at(ring + 1, s + 1), at(ring + 1, s)], [at(ring, s), at(ring, s + 1), at(ring + 1, s + 1)]);
    }
    triangles.push([1, at(rings.length - 1, s), at(rings.length - 1, s + 1)]);
  }
  return { positions, normals, triangles };
}
