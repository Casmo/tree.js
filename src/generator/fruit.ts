import { cos, sin } from '../math';
import type { FruitType, PlantDefinition, VariationDefinition } from '../definition';
import { fruitSeasonAttribute } from '../season/profile';
import type { Random } from '../random';
import { seedRandom } from '../random';
import { createAttributes } from './attributes';
import { branchFrames, sampleBranch } from './frames';
import { clumpTemplate, orient, solidGeometry, type SolidTemplate } from './leaf-shapes';
import type { GeometryBuffers, GrowthWindow, SkeletonBranch, SkeletonFruit, Vec3 } from './types';
import { NO_SWAY, type PartSway } from './wind';
import { add, cross, dot, length, lerp, normalize, perpendicular, scale } from './vec';

const DEG = Math.PI / 180;
/** Angle between twig and Fruit when it does not hang (`hang` 0), degrees. */
const FRUIT_TILT = 60;
/** Fruit sits on the outer part of its twig: from this fraction of the twig length to its tip. */
const FRUIT_START = 0.3;
/** A `seedhead` sits at its twig's end: from this fraction of the twig length to its tip. */
const TWIG_END = 0.85;
/** Fruit starts to grow no earlier than this Growth (it shows for the last part of Growth) ... */
const FRUIT_GROWTH_START = 0.7;
/** ... plus up to this much per Fruit (from the Seed). */
const FRUIT_GROWTH_JITTER = 0.05;

/**
 * Places Fruit on the outermost branches, those of level `outermost` (the trunk if there are no branch levels), `fruit.count`
 * per branch (a fraction = a chance of one more). `random` is the Generator's `fork('fruit')`: each Fruit draws from its own
 * `random.fork(fruitId)`, so Fruit never shifts the branches or leaves (ADR 0006).
 */
export function placeFruit(definition: PlantDefinition, branches: SkeletonBranch[], outermost: number, random: Random): SkeletonFruit[] {
  const { fruit } = definition;
  if (!fruit || fruit.count === 0) return [];
  const half = definition.variation.color / 2;
  const tintRandom = random.fork('tint');
  const treeTint = [0, 1, 2].map(() => tintRandom.range(-half, half));

  // A fractional count is a chance of one more Fruit per twig, drawn from the twig's own fork (so a
  // higher chance keeps the Fruit a lower one had, and whole counts draw nothing extra).
  const start = fruit.type === 'seedhead' ? TWIG_END : FRUIT_START;
  const whole = Math.floor(fruit.count);
  const chance = fruit.count - whole;
  const out: SkeletonFruit[] = [];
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
      const direction = fruitDirection(at.tangent, across, fruit.hang);
      const side0 = cross(direction, [0, 1, 0]);
      const normal = dot(side0, side0) > 1e-6 ? normalize(cross(normalize(side0), direction)) : perpendicular(direction);
      const size = fruit.size * (1 + r.range(-fruit.sizeVariation, fruit.sizeVariation));
      const brightness = r.range(-half, half);
      const tint = treeTint.map((c) => 1 + c + brightness) as Vec3;
      out.push({ id, branch: branch.path, index: i, attach: t, position: at.position, direction, normal, size, tint });
    }
  }
  return out;
}

/**
 * The direction a Fruit hangs in from a twig running along `tangent`, `across` being the unit direction around
 * the twig it sits on: out from the twig at {@link FRUIT_TILT}, lowered towards straight down by `hang`.
 */
export function fruitDirection(tangent: Vec3, across: Vec3, hang: number): Vec3 {
  const tilt = FRUIT_TILT * DEG;
  const outward = normalize(add(scale(tangent, cos(tilt)), scale(across, sin(tilt))));
  const hanging = lerp(outward, [0, -1, 0], hang);
  return length(hanging) > 1e-3 ? normalize(hanging) : across;
}

/**
 * When each Fruit grows: only in the last part of Growth (from about {@link FRUIT_GROWTH_START},
 * never before its twig is fully grown), so a sapling bears none. Computed apart from the other
 * parts' timing, so Fruit never shifts the Growth of wood or leaves.
 */
export function fruitGrowth(seed: number, fruit: SkeletonFruit[], twigGrowth: ReadonlyMap<string, GrowthWindow>): GrowthWindow[] {
  return fruit.map((f) => {
    const from = FRUIT_GROWTH_START + seedRandom(seed, `growth/fruit/${f.id}`) * FRUIT_GROWTH_JITTER;
    return { start: Math.min(Math.max(from, twigGrowth.get(f.branch)?.end ?? 0), 1), end: 1 };
  });
}

/**
 * Fruit geometry: one small solid per Fruit from its Fruit Type's template, hanging from its
 * attachment point. Vertex colours carry the Seed's tint; `aSeason` = (timing shift, fruit rank, 0);
 * it sways with its twig at the attachment point (no leaf flutter).
 */
export function fruitGeometry(
  fruit: SkeletonFruit[],
  { type, sides }: { type: FruitType; sides?: number | undefined },
  level: number,
  seed: number,
  variation: Pick<VariationDefinition, 'season'>,
  growth: GrowthWindow[],
  sway: readonly PartSway[],
): GeometryBuffers {
  if (fruit.length === 0) return emptyGeometry();
  return solidGeometry(fruitTemplate(type, sides), fruit, (f, i) => {
    return {
      level,
      attach: f.attach,
      random: seedRandom(seed, `fruit/${f.id}`),
      origin: f.position,
      season: fruitSeasonAttribute(seed, variation, f.id),
      growth: growth[i] ?? { start: 0, end: 0 },
      sway: sway[i] ?? NO_SWAY,
    };
  });
}

/** Empty geometry buffers (a tree without Fruit). */
export function emptyGeometry(): GeometryBuffers {
  return {
    positions: new Float32Array(0),
    normals: new Float32Array(0),
    uvs: new Float32Array(0),
    colors: new Float32Array(0),
    indices: new Uint32Array(0),
    attributes: createAttributes(0),
  };
}

// --- Fruit Type templates: closed solids in units of the Fruit size, z = 0 at the twig .. 1 at the far end.

/** A solid of revolution around z: rings of `sides` vertices at (z, radius), closed by a point at each end. */
function lathe(profile: [number, number][], sides: number, ends: [number, number], twist = 0): SolidTemplate {
  const positions: Vec3[] = [[0, 0, ends[0]], [0, 0, ends[1]]];
  const normals: Vec3[] = [[0, 0, -1], [0, 0, 1]];
  const triangles: [number, number, number][] = [];
  profile.forEach(([z, r], ring) => {
    for (let s = 0; s < sides; s++) {
      const angle = ((s + ring * twist) / sides) * Math.PI * 2;
      const radial: Vec3 = [cos(angle), sin(angle), 0];
      positions.push([radial[0] * r, radial[1] * r, z]);
      normals.push(radial);
    }
  });
  const at = (ring: number, s: number) => 2 + ring * sides + (s % sides);
  for (let s = 0; s < sides; s++) {
    triangles.push([0, at(0, s), at(0, s + 1)]);
    for (let ring = 0; ring < profile.length - 1; ring++) {
      triangles.push([at(ring, s), at(ring + 1, s), at(ring + 1, s + 1)], [at(ring, s), at(ring + 1, s + 1), at(ring, s + 1)]);
    }
    triangles.push([1, at(profile.length - 1, s + 1), at(profile.length - 1, s)]);
  }
  return orient({ positions, normals, triangles });
}

/** Chestnut husk: a ball (icosphere, diameter 0.8) with a spike at each of the icosahedron's 12 corners. */
function nutTemplate(): SolidTemplate {
  const ico = clumpTemplate();
  const centre: Vec3 = [0, 0, 0.5];
  const directions = ico.positions.map((p) => normalize([p[0], p[1], p[2] - 0.5]));
  const midpoints = new Map<string, number>();
  const midpoint = (a: number, b: number): number => {
    const key = a < b ? `${a}-${b}` : `${b}-${a}`;
    let index = midpoints.get(key);
    if (index === undefined) {
      index = directions.push(normalize(add(directions[a]!, directions[b]!))) - 1;
      midpoints.set(key, index);
    }
    return index;
  };
  const triangles: [number, number, number][] = ico.triangles.flatMap(([a, b, c]) => {
    const [ab, bc, ca] = [midpoint(a, b), midpoint(b, c), midpoint(c, a)];
    return [[a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]] as [number, number, number][];
  });
  // The first 12 directions are the icosahedron corners: the spikes.
  const positions = directions.map((d, i) => add(centre, scale(d, i < 12 ? 0.5 : 0.36)));
  return orient({ positions, normals: directions, triangles });
}

/** Wisteria pod: rings along its length, seeds (bumps) along it, half width and half thickness, sideways curve (template units). */
const POD = { rings: 25, coarseRings: 3, seeds: 5, width: 0.07, thickness: 0.025, curve: 0.08 } as const;

/**
 * Wisteria pod: a long, flat bean pod along z (length 1), curving sideways (x) in its flat plane and
 * thicker where each seed sits, tapering to a point at both ends. A cross-section is an ellipse of
 * `sides` vertices; coarse = three rings without seed bumps.
 */
function podTemplate(sides: number, coarse: boolean): SolidTemplate {
  const count = coarse ? POD.coarseRings : POD.rings;
  const positions: Vec3[] = [[0, 0, 0], [0, 0, 1]];
  const normals: Vec3[] = [[0, 0, -1], [0, 0, 1]];
  const rings: [number, number, number, number][] = [];
  for (let ring = 0; ring < count; ring++) {
    const z = coarse ? (ring + 1) / (count + 1) : 0.025 + (0.95 * ring) / (count - 1);
    const envelope = Math.sqrt(sin(Math.PI * z));
    const seed = coarse ? 1 : 0.5 - 0.5 * cos(2 * Math.PI * POD.seeds * z);
    rings.push([z, POD.curve * sin(Math.PI * z), POD.width * envelope * (0.9 + 0.1 * seed), POD.thickness * envelope * (0.6 + 0.4 * seed)]);
  }
  for (const [z, x, w, h] of rings) {
    for (let s = 0; s < sides; s++) {
      const angle = (s / sides) * Math.PI * 2;
      positions.push([x + cos(angle) * w, sin(angle) * h, z]);
      normals.push(normalize([cos(angle) / w, sin(angle) / h, 0]));
    }
  }
  return orient({ positions, normals, triangles: tube(count, sides, 0, 1, 2) });
}

/**
 * The triangles of a tube of `rings` rings of `sides` vertices (from vertex `first`), closed by
 * the point `start` before its first ring and the point `end` after its last.
 */
function tube(rings: number, sides: number, start: number, end: number, first: number): [number, number, number][] {
  const at = (ring: number, s: number) => first + ring * sides + (s % sides);
  const triangles: [number, number, number][] = [];
  for (let s = 0; s < sides; s++) {
    triangles.push([start, at(0, s), at(0, s + 1)]);
    for (let ring = 0; ring < rings - 1; ring++) {
      triangles.push([at(ring, s), at(ring + 1, s), at(ring + 1, s + 1)], [at(ring, s), at(ring + 1, s + 1), at(ring, s + 1)]);
    }
    triangles.push([end, at(rings - 1, s + 1), at(rings - 1, s)]);
  }
  return triangles;
}

/** Clematis seedhead (template units, diameter about 0.9): tails, their length and curl (radians), core centre and radius. */
const SEEDHEAD = { tails: 16, tailLength: 0.38, tailRadius: 0.018, curl: 1.2, centre: 0.5, core: 0.1 } as const;

/** Merges closed solids into one template. */
function merge(parts: SolidTemplate[]): SolidTemplate {
  const out: SolidTemplate = { positions: [], normals: [], triangles: [] };
  for (const part of parts) {
    const offset = out.positions.length;
    out.positions.push(...part.positions);
    out.normals.push(...part.normals);
    out.triangles.push(...part.triangles.map((t) => t.map((i) => i + offset) as [number, number, number]));
  }
  return out;
}

/**
 * Clematis seedhead: a thin stalk from the twig to a small solid core (`sides` around), and
 * {@link SEEDHEAD}.tails thin, tapering solid tails radiating out from the core (spread over all
 * directions but back along the stalk), each curling the same way round the head's axis.
 */
function seedheadTemplate(sides: number): SolidTemplate {
  const { centre, core } = SEEDHEAD;
  const stalk = lathe([[0.02, 0.02], [centre - core, 0.02]], 3, [0, centre - core * 0.8]);
  const head = lathe([[centre - core * 0.7, core * 0.7], [centre, core], [centre + core * 0.7, core * 0.7]], sides, [centre - core, centre + core]);
  const tails: SolidTemplate[] = [];
  for (let i = 0; i < SEEDHEAD.tails; i++) {
    // Fibonacci spiral over the sphere from straight out (z = 1) to 60° past sideways, so no tail runs back down the stalk.
    const z = 1 - (1.5 * (i + 0.5)) / SEEDHEAD.tails;
    const around = i * Math.PI * (3 - Math.sqrt(5));
    const r = Math.sqrt(1 - z * z);
    tails.push(tailTemplate([r * cos(around), r * sin(around), z]));
  }
  return orient(merge([stalk, head, ...tails]));
}

/** One curling seedhead tail along `out` from inside the core: a 3-sided tapering tube ending in a point. */
function tailTemplate(out: Vec3): SolidTemplate {
  const { centre, core, tailLength, tailRadius, curl } = SEEDHEAD;
  const axis: Vec3 = [0, 0, 1];
  const side0 = cross(axis, out);
  const curlTo = dot(side0, side0) > 1e-6 ? normalize(side0) : perpendicular(out);
  const steps = 3;
  // The centre line: from inside the core, its heading turning from `out` towards `curlTo` by `curl` over its length.
  const line: Vec3[] = [add([0, 0, centre], scale(out, core * 0.8))];
  const headings: Vec3[] = [];
  for (let k = 0; k < steps; k++) {
    const angle = (curl * (k + 0.5)) / steps;
    const heading = normalize(add(scale(out, cos(angle)), scale(curlTo, sin(angle))));
    headings.push(heading);
    line.push(add(line[k]!, scale(heading, tailLength / steps)));
  }
  const positions: Vec3[] = [line[0]!, line[steps]!];
  const normals: Vec3[] = [scale(out, -1), headings[steps - 1]!];
  for (let k = 0; k < steps; k++) {
    const heading = headings[Math.max(k - 1, 0)]!;
    const u = normalize(cross(heading, curlTo));
    const v = cross(heading, u);
    const radius = tailRadius * (1 - k / steps);
    for (let s = 0; s < 3; s++) {
      const angle = (s / 3) * Math.PI * 2;
      const radial = add(scale(u, cos(angle)), scale(v, sin(angle)));
      positions.push(add(line[k]!, scale(radial, radius)));
      normals.push(radial);
    }
  }
  return { positions, normals, triangles: tube(steps, 3, 0, 1, 2) };
}

/** Low-detail clematis seedhead: a lumpy ball (an icosahedron with its corners pushed in and out). */
function coarseSeedheadTemplate(): SolidTemplate {
  const ico = clumpTemplate();
  const directions = ico.positions.map((p) => normalize([p[0], p[1], p[2] - 0.5]));
  const lumps = [0.06, -0.05, 0];
  return orient({
    positions: directions.map((d, i) => add([0, 0, SEEDHEAD.centre], scale(d, 0.42 + lumps[i % 3]!))),
    normals: directions,
    triangles: ico.triangles,
  });
}

/** The Fruit Types drawn as solids of revolution. */
type LatheType = Exclude<FruitType, 'nut' | 'pod' | 'seedhead'>;

/** Each Fruit Type's smooth profile (z, radius) along its axis, and its end points. */
const PROFILES: Record<LatheType, { rings: [number, number][]; ends: [number, number]; twist?: number }> = {
  round: { rings: [[0.04, 0.22], [0.2, 0.44], [0.45, 0.5], [0.7, 0.45], [0.9, 0.28]], ends: [0.1, 1] },
  pear: { rings: [[0.08, 0.1], [0.25, 0.18], [0.45, 0.3], [0.65, 0.4], [0.82, 0.38], [0.95, 0.2]], ends: [0, 1] },
  // Staggered rings (half a side per ring) give the cone its scales.
  cone: { rings: [[0.08, 0.2], [0.22, 0.32], [0.38, 0.36], [0.54, 0.34], [0.7, 0.28], [0.86, 0.18]], ends: [0, 1], twist: 0.5 },
  berry: { rings: [[0.15, 0.36], [0.5, 0.5], [0.85, 0.36]], ends: [0, 1] },
};

/** Coarse profiles (low detail): two rings (berry one), a few flat facets. */
const COARSE: Record<LatheType, [number, number][]> = {
  round: [[0.28, 0.48], [0.72, 0.42]],
  pear: [[0.3, 0.2], [0.75, 0.4]],
  cone: [[0.25, 0.32], [0.65, 0.28]],
  berry: [[0.5, 0.5]],
};

/** At or below this many sides, Fruit uses the coarse profiles (and the nut a plain icosahedron). */
export const COARSE_SIDES = 5;

/** The default templates: each Fruit Type's own sides (Definitions without `fruit.sides`). */
const DEFAULT_SIDES: Record<LatheType, number> = { round: 8, pear: 8, cone: 7, berry: 6 };

/** The pod's and seedhead core's own sides. */
const DEFAULT_POD_SIDES = 8;
const DEFAULT_SEEDHEAD_SIDES = 6;

const templates = new Map<string, SolidTemplate>();

/** The template of a Fruit Type drawn with `sides` faces around (absent = the Type's own detail), cached. */
function fruitTemplate(type: FruitType, sides?: number): SolidTemplate {
  const key = `${type}/${sides ?? ''}`;
  let template = templates.get(key);
  if (!template) {
    const coarse = sides !== undefined && sides <= COARSE_SIDES;
    if (type === 'nut') template = coarse ? coarseNutTemplate() : nutTemplate();
    else if (type === 'pod') template = podTemplate(sides ?? DEFAULT_POD_SIDES, coarse);
    else if (type === 'seedhead') template = coarse ? coarseSeedheadTemplate() : seedheadTemplate(sides ?? DEFAULT_SEEDHEAD_SIDES);
    else {
      const { rings, ends, twist } = PROFILES[type];
      template = lathe(coarse ? COARSE[type] : rings, sides ?? DEFAULT_SIDES[type], ends, twist);
    }
    templates.set(key, template);
  }
  return template;
}

/** Low-detail chestnut husk: an icosahedron (its corners are the spikes). */
function coarseNutTemplate(): SolidTemplate {
  const ico = clumpTemplate();
  const directions = ico.positions.map((p) => normalize([p[0], p[1], p[2] - 0.5]));
  return orient({ positions: directions.map((d) => add([0, 0, 0.5], scale(d, 0.45))), normals: directions, triangles: ico.triangles });
}
