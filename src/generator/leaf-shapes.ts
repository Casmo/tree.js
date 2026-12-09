import { cos, sin } from '../math';
import { DEFAULT_LEAF_MASSES, type LeavesDefinition, type LeafShape, type VariationDefinition } from '../definition';
import { leafSeasonAttribute } from '../season/profile';
import { seedRandom } from '../random';
import { createAttributes, createLeafAttributes, leafPartGrowth, writePart, type PartInfo } from './attributes';
import { massLeafGeometry } from './leaf-masses';
import { leafGeometry } from './leaves';
import type { GeometryBuffers, LeafGrowth, SkeletonLeaf, Vec3 } from './types';
import { LEAF_FLUTTER, type PartSway } from './wind';
import { add, cross, dot, normalize, scale, sub } from './vec';

/**
 * A closed solid leaf shape in a leaf's local frame, in units of the leaf size:
 * x = across (side), y = the leaf normal, z = along the leaf direction (0 = attachment, 1 = tip).
 * `normals` are outward unit normals (smooth; a flat-shaded material makes them faceted).
 */
export interface SolidTemplate {
  positions: Vec3[];
  normals: Vec3[];
  triangles: [number, number, number][];
}

const GOLDEN = (1 + Math.sqrt(5)) / 2;

/** Low-poly foliage ball: an icosahedron of diameter 1, from the attachment point out along the leaf. */
export function clumpTemplate(): SolidTemplate {
  const raw: Vec3[] = [
    [-1, GOLDEN, 0], [1, GOLDEN, 0], [-1, -GOLDEN, 0], [1, -GOLDEN, 0],
    [0, -1, GOLDEN], [0, 1, GOLDEN], [0, -1, -GOLDEN], [0, 1, -GOLDEN],
    [GOLDEN, 0, -1], [GOLDEN, 0, 1], [-GOLDEN, 0, -1], [-GOLDEN, 0, 1],
  ];
  const normals = raw.map((v) => normalize(v));
  const centre: Vec3 = [0, 0, 0.5];
  const triangles: [number, number, number][] = [
    [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
    [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
    [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
  ];
  return { positions: normals.map((n) => add(centre, scale(n, 0.5))), normals, triangles };
}

/**
 * Stylized foliage puff: an icosphere (the clump's icosahedron with every triangle split in
 * four, new vertices pushed onto the sphere), diameter 1, from the attachment point outward.
 * Smooth radial normals, so toon shading makes it read as a soft round ball.
 */
function puffTemplate(): SolidTemplate {
  const ico = clumpTemplate();
  const centre: Vec3 = [0, 0, 0.5];
  const normals = [...ico.normals];
  const midpoints = new Map<string, number>();
  const midpoint = (a: number, b: number): number => {
    const key = a < b ? `${a}-${b}` : `${b}-${a}`;
    let index = midpoints.get(key);
    if (index === undefined) {
      index = normals.push(normalize(add(normals[a]!, normals[b]!))) - 1;
      midpoints.set(key, index);
    }
    return index;
  };
  const triangles: [number, number, number][] = ico.triangles.flatMap(([a, b, c]) => {
    const [ab, bc, ca] = [midpoint(a, b), midpoint(b, c), midpoint(c, a)];
    return [[a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]] as [number, number, number][];
  });
  return { positions: normals.map((n) => add(centre, scale(n, 0.5))), normals, triangles };
}

/** Needle tuft: a slim five-sided spindle from the attachment point (z = 0) to the tip (z = 1). */
const NEEDLE_SIDES = 5;
const NEEDLE_RADIUS = 0.28;
const NEEDLE_WAIST = 0.25;
function needleTemplate(): SolidTemplate {
  const positions: Vec3[] = [[0, 0, 0], [0, 0, 1]];
  const normals: Vec3[] = [[0, 0, -1], [0, 0, 1]];
  const triangles: [number, number, number][] = [];
  for (let s = 0; s < NEEDLE_SIDES; s++) {
    const angle = (s / NEEDLE_SIDES) * Math.PI * 2;
    const radial: Vec3 = [cos(angle), sin(angle), 0];
    positions.push([radial[0] * NEEDLE_RADIUS, radial[1] * NEEDLE_RADIUS, NEEDLE_WAIST]);
    normals.push(radial);
    const a = 2 + s;
    const b = 2 + ((s + 1) % NEEDLE_SIDES);
    triangles.push([a, b, 1], [b, a, 0]);
  }
  return { positions, normals, triangles };
}

const TEMPLATES: Record<SolidShape, SolidTemplate> = {
  clump: orient(clumpTemplate()),
  needle: orient(needleTemplate()),
  puff: orient(puffTemplate()),
};

/**
 * The leaf mesh for a Definition's `leaves` (its shape: cards, solids or Leaf Masses), for the placed
 * `leaves` with their Growth windows and Wind sway. `cling` (a Climber's: the Host normal where each leaf clings,
 * null where it hangs free) makes Leaf Masses hug the Host (ADR 0028).
 */
export function shapedLeafGeometry(
  leaves: SkeletonLeaf[],
  definition: Pick<LeavesDefinition, 'shape' | 'masses' | 'massLayering'>,
  level: number,
  seed: number,
  variation: Pick<VariationDefinition, 'season'>,
  growth: LeafGrowth[],
  sway: readonly PartSway[],
  cling?: readonly (Vec3 | null)[],
): GeometryBuffers {
  const { shape } = definition;
  if (shape === 'card') return leafGeometry(leaves, level, seed, variation, growth, sway);
  if (shape === 'mass') return massLeafGeometry(leaves, { count: definition.masses ?? DEFAULT_LEAF_MASSES, layering: definition.massLayering ?? 1 }, level, seed, variation, growth, sway, cling);
  return solidLeafGeometry(leaves, shape, level, seed, variation, growth, sway);
}

/** The leaf shapes drawn as one small closed mesh per leaf. */
type SolidShape = Exclude<LeafShape, 'card' | 'mass'>;

/** Fixes each triangle's winding so its front face points along its vertex normals (CCW = front). */
export function orient(template: SolidTemplate): SolidTemplate {
  const { positions: p, normals: n } = template;
  const triangles = template.triangles.map(([a, b, c]): [number, number, number] => {
    const face = cross(sub(p[b]!, p[a]!), sub(p[c]!, p[a]!));
    return dot(face, add(add(n[a]!, n[b]!), n[c]!)) >= 0 ? [a, b, c] : [a, c, b];
  });
  return { ...template, triangles };
}

/**
 * Leaf geometry for the solid shapes ('clump', 'needle', 'puff'): one small closed mesh per leaf,
 * placed in the leaf's frame (across, normal, direction) and scaled by its size. Like cards,
 * every vertex carries the leaf's tint as its colour and the leaf's part attributes.
 */
export function solidLeafGeometry(
  leaves: SkeletonLeaf[],
  shape: SolidShape,
  level: number,
  seed: number,
  variation: Pick<VariationDefinition, 'season'> = { season: 0 },
  growth: LeafGrowth[] = [],
  sway: readonly PartSway[] = [],
): GeometryBuffers {
  return solidGeometry(TEMPLATES[shape], leaves, (leaf, l) => ({
    level,
    attach: leaf.attach,
    random: seedRandom(seed, leaf.id),
    origin: leaf.position,
    season: leafSeasonAttribute(seed, variation, leaf.id),
    ...leafPartGrowth(growth[l], leaf.position),
    sway: sway[l] ?? LEAF_FLUTTER,
  }));
}

/** One placed copy of a solid template: its base point, frame (direction, normal), size and tint. */
export interface SolidPlacement {
  position: Vec3;
  /** Unit vector from the base point to the far end (template z). */
  direction: Vec3;
  /** Unit vector across it (template y), perpendicular to `direction`. */
  normal: Vec3;
  size: number;
  /** Vertex colour (RGB multiplier). */
  tint: Vec3;
}

/**
 * One small closed mesh per placement: the template in the placement's frame
 * (across, normal, direction), scaled by its size, every vertex carrying the placement's tint
 * as its colour and its part attributes (`part`).
 */
export function solidGeometry<P extends SolidPlacement>(
  template: SolidTemplate,
  placements: readonly P[],
  part: (placement: P, index: number) => PartInfo,
): GeometryBuffers {
  const n = template.positions.length;
  const positions = new Float32Array(placements.length * n * 3);
  const normals = new Float32Array(placements.length * n * 3);
  const uvs = new Float32Array(placements.length * n * 2);
  const colors = new Float32Array(placements.length * n * 3);
  const indices = new Uint32Array(placements.length * template.triangles.length * 3);
  const parts = placements.map((placement, l) => part(placement, l));
  const attributes = (parts.some((info) => info.twig) ? createLeafAttributes : createAttributes)(placements.length * n);
  placements.forEach((placement, l) => {
    const side = cross(placement.normal, placement.direction); // (side, normal, direction) is right-handed, so winding is kept
    const toWorld = ([x, y, z]: Vec3): Vec3 =>
      add(add(scale(side, x), scale(placement.normal, y)), scale(placement.direction, z));
    const info = parts[l]!;
    for (let c = 0; c < n; c++) {
      const v = l * n + c;
      const local = template.positions[c]!;
      positions.set(add(placement.position, scale(toWorld(local), placement.size)), v * 3);
      normals.set(normalize(toWorld(template.normals[c]!)), v * 3);
      const along = Math.min(Math.max(local[2], 0), 1);
      uvs.set([local[0] + 0.5, along], v * 2);
      colors.set(placement.tint, v * 3);
      writePart(attributes, v, info, along);
    }
    template.triangles.forEach((triangle, t) => {
      indices.set(triangle.map((i) => l * n + i), (l * template.triangles.length + t) * 3);
    });
  });
  return { positions, normals, uvs, colors, indices, attributes };
}
