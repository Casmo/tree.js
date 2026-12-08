import { describe, expect, it } from 'vitest';
import { parseDefinition } from '../definition';
import { generatePlant, hashPlantData, type GeometryBuffers, type SkeletonBranch, type Vec3, type PlantData, type TreeSkeleton } from './index';

const def = parseDefinition({ schemaVersion: 2 });

describe('generatePlant', () => {
  it('gives an identical geometry hash for the same Definition and Seed', () => {
    expect(hashPlantData(generatePlant(def, 1))).toBe(hashPlantData(generatePlant(def, 1)));
  });

  it('gives a different geometry hash for a different Seed', () => {
    expect(hashPlantData(generatePlant(def, 1))).not.toBe(hashPlantData(generatePlant(def, 2)));
  });

  it('builds a closed-index, well-formed trunk mesh', () => {
    const { wood: geometry } = generatePlant(def, 5);
    const vertexCount = geometry.positions.length / 3;
    expect(geometry.normals.length).toBe(geometry.positions.length);
    expect(geometry.uvs.length).toBe(vertexCount * 2);
    expect(geometry.indices.length % 3).toBe(0);
    expect(geometry.indices.length).toBeGreaterThan(0);
    for (const i of geometry.indices) expect(i).toBeLessThan(vertexCount);
    for (let v = 0; v < vertexCount; v++) {
      const [x, y, z] = [geometry.normals[v * 3]!, geometry.normals[v * 3 + 1]!, geometry.normals[v * 3 + 2]!];
      expect(Math.hypot(x, y, z)).toBeCloseTo(1, 4);
    }
    expectFrontFacesAlongNormals(geometry);
  });

  it('grows the trunk up from the origin (its base ring sunk a tenth of its radius) to about its Definition length', () => {
    const tall = parseDefinition({ schemaVersion: 2, trunk: { length: 10, lengthVariation: 0.1 }, branches: [] });
    const { wood: geometry } = generatePlant(tall, 3);
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 1; i < geometry.positions.length; i += 3) {
      minY = Math.min(minY, geometry.positions[i]!);
      maxY = Math.max(maxY, geometry.positions[i]!);
    }
    expect(minY).toBeCloseTo(-0.1 * tall.tree.trunk.radius, 5);
    expect(maxY).toBeGreaterThan(10 * 0.85);
    expect(maxY).toBeLessThan(10 * 1.15);
  });

  it('exposes the trunk as the root branch of the skeleton with path "0"', () => {
    const { skeleton } = generatePlant(def, 1);
    expect(skeleton.branches[0]!.path).toBe('0');
    expect(skeleton.branches[0]!.parent).toBeNull();
    expect(skeleton.branches[0]!.level).toBe(0);
  });

  it('a Definition without branch levels grows only a trunk', () => {
    const bare = parseDefinition({ schemaVersion: 2, branches: [] });
    expect(generatePlant(bare, 1).skeleton.branches.map((b) => b.path)).toEqual(['0']);
  });

  it('matches the golden geometry hash for the default Definition (determinism across releases)', () => {
    expect(hashPlantData(generatePlant(def, 42))).toMatchSnapshot();
  });
});

/** Counter-clockwise triangles (three.js front faces) must face the way their vertex normals point. */
function expectFrontFacesAlongNormals(g: GeometryBuffers): void {
  const p = (i: number) => [g.positions[i * 3]!, g.positions[i * 3 + 1]!, g.positions[i * 3 + 2]!];
  let agree = 0;
  const triangles = g.indices.length / 3;
  for (let t = 0; t < triangles; t++) {
    const [a, b, c] = [g.indices[t * 3]!, g.indices[t * 3 + 1]!, g.indices[t * 3 + 2]!];
    const [pa, pb, pc] = [p(a), p(b), p(c)];
    const e1 = [pb[0]! - pa[0]!, pb[1]! - pa[1]!, pb[2]! - pa[2]!];
    const e2 = [pc[0]! - pa[0]!, pc[1]! - pa[1]!, pc[2]! - pa[2]!];
    const face = [e1[1]! * e2[2]! - e1[2]! * e2[1]!, e1[2]! * e2[0]! - e1[0]! * e2[2]!, e1[0]! * e2[1]! - e1[1]! * e2[0]!];
    const n = [0, 1, 2].map((k) => g.normals[a * 3 + k]! + g.normals[b * 3 + k]! + g.normals[c * 3 + k]!);
    if (face[0]! * n[0]! + face[1]! * n[1]! + face[2]! * n[2]! > 0) agree++;
  }
  expect(agree).toBe(triangles);
}

/** Direction of a branch's centre line at fraction t of its length (segment containing t). */
function tangentAt(branch: SkeletonBranch, t: number): Vec3 {
  const lengths = branch.points.slice(1).map((p, i) => distance(p.position, branch.points[i]!.position));
  let target = t * lengths.reduce((a, b) => a + b, 0);
  let i = 0;
  while (i < lengths.length - 1 && target > lengths[i]!) target -= lengths[i++]!;
  return direction(branch.points[i]!.position, branch.points[i + 1]!.position);
}

/** The direction a child branch leaves its parent in: its declared angle, before any bend or gravity. */
function firstDirection(branch: SkeletonBranch): Vec3 {
  return branch.direction;
}

const distance = (a: Vec3, b: Vec3) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
function direction(a: Vec3, b: Vec3): Vec3 {
  const d = distance(a, b);
  return [(b[0] - a[0]) / d, (b[1] - a[1]) / d, (b[2] - a[2]) / d];
}
function angleBetween(a: Vec3, b: Vec3): number {
  const cos = Math.min(1, Math.max(-1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]));
  return (Math.acos(cos) * 180) / Math.PI;
}

function pathLength(branch: SkeletonBranch): number {
  let length = 0;
  for (let i = 1; i < branch.points.length; i++) {
    const [a, b] = [branch.points[i - 1]!.position, branch.points[i]!.position];
    length += Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  }
  return length;
}

describe('branching skeleton', () => {
  const three = parseDefinition({
    schemaVersion: 2,
    branches: [{ count: 6, angleVariation: 0.3 }, { count: 4, start: 0.1, end: 0.6 }, { count: 2, gravity: -0.5 }],
  });

  it('grows every branching level, each branch addressed as <parent path>.<index>', () => {
    const { skeleton } = generatePlant(three, 7);
    const byPath = new Map(skeleton.branches.map((b) => [b.path, b]));
    expect(new Set(skeleton.branches.map((b) => b.level))).toEqual(new Set([0, 1, 2, 3]));
    for (const branch of skeleton.branches.slice(1)) {
      const parent = byPath.get(branch.parent!);
      expect(parent).toBeDefined();
      expect(branch.level).toBe(parent!.level + 1);
      expect(branch.path).toMatch(new RegExp(`^${branch.parent!.replace(/\./g, '\\.')}\\.\\d+$`));
    }
    // Siblings are numbered 0..n-1 without gaps.
    for (const parent of skeleton.branches) {
      const indices = skeleton.branches
        .filter((b) => b.parent === parent.path)
        .map((b) => Number(b.path.split('.').at(-1)));
      expect(indices).toEqual(indices.map((_, i) => i));
    }
  });

  it('gives the same branch paths and points for the same Definition and Seed', () => {
    expect(generatePlant(three, 3).skeleton).toEqual(generatePlant(three, 3).skeleton);
  });

  it('keeps existing branches in place when a deeper level or the leaves change (Sculpt stability)', () => {
    const changed = parseDefinition({
      schemaVersion: 2,
      branches: [three.tree.branches[0], three.tree.branches[1], { count: 5 }],
      leaves: { count: 2, size: 1, angle: 70 },
    });
    const outer = (d: typeof three) =>
      generatePlant(d, 9).skeleton.branches.filter((b) => b.level <= 2);
    expect(outer(changed)).toEqual(outer(three));
  });

  it('keeps Seed variation within the ranges the Definition declares', () => {
    for (let seed = 0; seed < 25; seed++) {
      const { skeleton } = generatePlant(three, seed);
      const byPath = new Map(skeleton.branches.map((b) => [b.path, b]));
      for (const parent of skeleton.branches) {
        const level = three.tree.branches[parent.level];
        if (!level) continue;
        // Side branches; the Tip Branches have their own rules (tip-branches.test.ts).
        const children = skeleton.branches.filter((b) => b.parent === parent.path && !b.tip);
        expect(children).toHaveLength(level.count);
        for (const child of children) {
          expect(child.attach).toBeGreaterThanOrEqual(level.start);
          expect(child.attach).toBeLessThanOrEqual(level.end);
          const angle = angleBetween(tangentAt(parent, child.attach), firstDirection(child));
          expect(angle).toBeGreaterThanOrEqual(level.angle * (1 - level.angleVariation) - 1e-6);
          expect(angle).toBeLessThanOrEqual(level.angle * (1 + level.angleVariation) + 1e-6);
          const ratio = pathLength(child) / pathLength(byPath.get(child.parent!)!);
          expect(ratio).toBeGreaterThanOrEqual(level.length * (1 - level.lengthVariation) - 1e-9);
          expect(ratio).toBeLessThanOrEqual(level.length * (1 + level.lengthVariation) + 1e-9);
          expect(child.points[0]!.radius).toBeLessThanOrEqual(parent.points[0]!.radius * level.radius + 1e-9);
          expect(child.points.length).toBe(level.sections + 1);
        }
      }
    }
  });
});

describe('leaves', () => {
  const leafy = parseDefinition({
    schemaVersion: 2,
    branches: [{ count: 4 }, { count: 3 }],
    leaves: { count: 6, size: 0.4, sizeVariation: 0.3 },
    variation: { color: 0.2 },
  });

  it('puts the declared number of leaves on every outermost branch, each with a stable id', () => {
    const { skeleton } = generatePlant(leafy, 4);
    const outermost = skeleton.branches.filter((b) => b.level === 2);
    expect(outermost.length).toBeGreaterThan(0);
    expect(skeleton.leaves).toHaveLength(outermost.length * 6);
    for (const branch of outermost) {
      const ids = skeleton.leaves.filter((l) => l.branch === branch.path).map((l) => l.id);
      expect(ids).toEqual([0, 1, 2, 3, 4, 5].map((i) => `${branch.path}/${i}`));
    }
  });

  it('grows leaves on the trunk when there are no branch levels, and none when count is 0', () => {
    const trunkOnly = parseDefinition({ schemaVersion: 2, branches: [], leaves: { count: 3 } });
    expect(generatePlant(trunkOnly, 1).skeleton.leaves.map((l) => l.branch)).toEqual(['0', '0', '0']);
    const bare = parseDefinition({ schemaVersion: 2, leaves: { count: 0 } });
    const data = generatePlant(bare, 1);
    expect(data.skeleton.leaves).toEqual([]);
    expect(data.leaves.indices.length).toBe(0);
  });

  it('keeps leaf size and colour tint within the ranges the Definition declares', () => {
    for (let seed = 0; seed < 20; seed++) {
      for (const leaf of generatePlant(leafy, seed).skeleton.leaves) {
        expect(leaf.size).toBeGreaterThanOrEqual(0.4 * 0.7 - 1e-9);
        expect(leaf.size).toBeLessThanOrEqual(0.4 * 1.3 + 1e-9);
        for (const c of leaf.tint) {
          expect(c).toBeGreaterThanOrEqual(0.8 - 1e-9);
          expect(c).toBeLessThanOrEqual(1.2 + 1e-9);
        }
      }
    }
  });

  it('leaves all leaves the same colour when the Definition allows no colour variation', () => {
    const plain = parseDefinition({ schemaVersion: 2, variation: { color: 0 } });
    for (const leaf of generatePlant(plain, 3).skeleton.leaves) expect(leaf.tint).toEqual([1, 1, 1]);
  });

  it('varies leaf colours with the Seed', () => {
    const colour = (seed: number) => generatePlant(leafy, seed).skeleton.leaves[0]!.tint;
    expect(colour(1)).not.toEqual(colour(2));
  });

  it('builds a well-formed, vertex-coloured leaf mesh', () => {
    const { leaves, skeleton } = generatePlant(leafy, 2);
    const vertexCount = leaves.positions.length / 3;
    expect(vertexCount).toBeGreaterThanOrEqual(skeleton.leaves.length * 3);
    expect(leaves.normals.length).toBe(leaves.positions.length);
    expect(leaves.uvs.length).toBe(vertexCount * 2);
    expect(leaves.colors!.length).toBe(vertexCount * 3);
    for (const c of leaves.colors!) expect(c).toBeGreaterThanOrEqual(0.8 - 1e-6);
    for (const c of leaves.colors!) expect(c).toBeLessThanOrEqual(1.2 + 1e-6);
    for (const i of leaves.indices) expect(i).toBeLessThan(vertexCount);
    expectFrontFacesAlongNormals(leaves);
  });

  it('attaches each leaf to its branch', () => {
    const { skeleton } = generatePlant(leafy, 6);
    const byPath = new Map(skeleton.branches.map((b) => [b.path, b]));
    for (const leaf of skeleton.leaves) {
      const branch = byPath.get(leaf.branch)!;
      const nearest = Math.min(
        ...branch.points.map((p) =>
          Math.hypot(p.position[0] - leaf.position[0], p.position[1] - leaf.position[1], p.position[2] - leaf.position[2]),
        ),
      );
      expect(nearest).toBeLessThanOrEqual(pathLength(branch) / (branch.points.length - 1) + 1e-6);
    }
  });
});

describe('per-vertex attributes', () => {
  const levels = def.tree.branches.length;
  const data = generatePlant(def, 8);

  for (const [mesh, buffers] of [
    ['wood', data.wood],
    ['leaves', data.leaves],
  ] as const) {
    it(`${mesh}: every attribute has one value per vertex, within range`, () => {
      const vertexCount = buffers.positions.length / 3;
      const { aLevel, aAlong, aAttach, aRandom, aOrigin } = buffers.attributes;
      for (const a of [aLevel, aAlong, aAttach, aRandom]) {
        expect(a.itemSize).toBe(1);
        expect(a.array.length).toBe(vertexCount);
      }
      expect(aOrigin.itemSize).toBe(3);
      expect(aOrigin.array.length).toBe(vertexCount * 3);
      for (const a of [aAlong, aAttach, aRandom]) {
        for (const x of a.array) {
          expect(x).toBeGreaterThanOrEqual(0);
          expect(x).toBeLessThanOrEqual(1);
        }
      }
      for (const x of aLevel.array) {
        expect(Number.isInteger(x)).toBe(true);
        if (mesh === 'leaves') expect(x).toBe(levels + 1);
        else expect(x).toBeLessThanOrEqual(levels);
      }
    });
  }

  it('wood: each branch is pinned to its own base point, the trunk at the origin', () => {
    const { aOrigin, aLevel } = data.wood.attributes;
    const bases = new Set(data.skeleton.branches.map((b) => b.points[0]!.position.map((x) => Math.fround(x)).join()));
    const origins = new Set<string>();
    for (let v = 0; v < aLevel.array.length; v++) {
      const o = [...aOrigin.array.subarray(v * 3, v * 3 + 3)];
      origins.add(o.join());
      if (aLevel.array[v] === 0) expect(o).toEqual([0, 0, 0]);
    }
    expect(origins).toEqual(bases);
  });

  it('changing an attribute changes the hash', () => {
    const copy = generatePlant(def, 8);
    copy.wood.attributes.aRandom.array[0] = 0.123;
    expect(hashPlantData(copy)).not.toBe(hashPlantData(data));
  });
});

describe('leaf shapes', () => {
  const shaped = (shape: 'clump' | 'needle' | 'puff') =>
    parseDefinition({ schemaVersion: 2, branches: [{ count: 3 }], leaves: { count: 4, shape, size: 0.5, sizeVariation: 0 } });

  for (const shape of ['clump', 'needle', 'puff'] as const) {
    it(`${shape}: builds a closed, outward-facing solid per leaf, coloured by its tint`, () => {
      const { leaves, skeleton } = generatePlant(shaped(shape), 3);
      const vertexCount = leaves.positions.length / 3;
      const perLeaf = vertexCount / skeleton.leaves.length;
      expect(Number.isInteger(perLeaf)).toBe(true);
      expect(perLeaf).toBeGreaterThan(4);
      // Closed: every edge is shared by exactly two triangles (within one leaf's vertices).
      const edges = new Map<string, number>();
      for (let t = 0; t < leaves.indices.length; t += 3) {
        const tri = [leaves.indices[t]!, leaves.indices[t + 1]!, leaves.indices[t + 2]!];
        for (let k = 0; k < 3; k++) {
          const [a, b] = [tri[k]!, tri[(k + 1) % 3]!];
          const key = a < b ? `${a}-${b}` : `${b}-${a}`;
          edges.set(key, (edges.get(key) ?? 0) + 1);
        }
      }
      for (const n of edges.values()) expect(n).toBe(2);
      expectFrontFacesAlongNormals(leaves);
      skeleton.leaves.forEach((leaf, l) => {
        for (let v = l * perLeaf; v < (l + 1) * perLeaf; v++) {
          expect([...leaves.colors!.subarray(v * 3, v * 3 + 3)]).toEqual(leaf.tint.map((c) => Math.fround(c)));
          expect([...leaves.attributes.aOrigin.array.subarray(v * 3, v * 3 + 3)]).toEqual(leaf.position.map((c) => Math.fround(c)));
          const along = leaves.attributes.aAlong.array[v]!;
          expect(along).toBeGreaterThanOrEqual(0);
          expect(along).toBeLessThanOrEqual(1);
        }
      });
    });

    it(`${shape}: each leaf stays within its size from where it attaches`, () => {
      const { leaves, skeleton } = generatePlant(shaped(shape), 5);
      const perLeaf = leaves.positions.length / 3 / skeleton.leaves.length;
      skeleton.leaves.forEach((leaf, l) => {
        for (let v = l * perLeaf; v < (l + 1) * perLeaf; v++) {
          const p = leaves.positions.subarray(v * 3, v * 3 + 3);
          expect(distance([p[0]!, p[1]!, p[2]!], leaf.position)).toBeLessThanOrEqual(leaf.size * 1.001);
        }
      });
    });
  }

  it('a puff is a smooth round ball: every vertex half a leaf size from its centre, with radial normals', () => {
    const { leaves, skeleton } = generatePlant(shaped('puff'), 4);
    const perLeaf = leaves.positions.length / 3 / skeleton.leaves.length;
    expect(perLeaf).toBeGreaterThanOrEqual(40);
    skeleton.leaves.forEach((leaf, l) => {
      const centre: Vec3 = [0, 1, 2].map((k) => leaf.position[k]! + (leaf.direction[k]! * leaf.size) / 2) as Vec3;
      for (let v = l * perLeaf; v < (l + 1) * perLeaf; v++) {
        const p: Vec3 = [...leaves.positions.subarray(v * 3, v * 3 + 3)] as Vec3;
        const n: Vec3 = [...leaves.normals.subarray(v * 3, v * 3 + 3)] as Vec3;
        expect(distance(p, centre)).toBeCloseTo(leaf.size / 2, 4);
        const outward = [0, 1, 2].map((k) => (p[k]! - centre[k]!) / (leaf.size / 2));
        expect(outward[0]! * n[0] + outward[1]! * n[1] + outward[2]! * n[2]).toBeCloseTo(1, 4);
      }
    });
  });

  it('a needle points along its leaf direction: its tip is one leaf size away', () => {
    const { leaves, skeleton } = generatePlant(shaped('needle'), 2);
    const perLeaf = leaves.positions.length / 3 / skeleton.leaves.length;
    const leaf = skeleton.leaves[0]!;
    const tip: Vec3 = [0, 1, 2].map((k) => leaf.position[k]! + leaf.direction[k]! * leaf.size) as Vec3;
    const nearest = Math.min(
      ...Array.from({ length: perLeaf }, (_, v) => distance([...leaves.positions.subarray(v * 3, v * 3 + 3)] as Vec3, tip)),
    );
    expect(nearest).toBeLessThan(1e-5);
  });
});

describe('Crown Shape curves', () => {
  const level = { count: 12, start: 0.1, end: 0.95, angle: 60, lengthVariation: 0, angleVariation: 0, bend: 0 };
  const grow = (branch: Record<string, unknown> = {}, seed = 4) =>
    generatePlant(parseDefinition({ schemaVersion: 3, trunk: { bend: 0 }, branches: [{ ...level, ...branch }] }), seed);
  /** The trunk's side branches (its Tip Branch is not spread along it, see tip-branches.test.ts). */
  const firstLevel = (data: PlantData<TreeSkeleton>) => data.skeleton.branches.filter((b) => b.level === 1 && !b.tip);
  const DEG = 180 / Math.PI;
  /** Angle between a branch and the (straight, vertical) trunk, degrees. */
  const angleOf = (b: SkeletonBranch) => Math.acos(b.direction[1]) * DEG;

  it('branch length by attach position follows the length curve (linear between keyframes)', () => {
    const flat = firstLevel(grow());
    // A ball: short at the base and the tip, full length in the middle.
    const shaped = firstLevel(grow({ lengthProfile: [{ t: 0, value: 0.4 }, { t: 0.5, value: 1 }, { t: 1, value: 0.4 }] }));
    expect(shaped.map((b) => b.attach)).toEqual(flat.map((b) => b.attach));
    shaped.forEach((b, i) => {
      const expected = 1 - 1.2 * Math.abs(b.attach - 0.5);
      expect(pathLength(b) / pathLength(flat[i]!)).toBeCloseTo(expected, 5);
    });
  });

  it('the length curve holds its first and last value outside its keyframes', () => {
    const flat = firstLevel(grow());
    const shaped = firstLevel(grow({ lengthProfile: [{ t: 0.5, value: 0.3 }, { t: 0.7, value: 1 }] }));
    shaped.forEach((b, i) => {
      const ratio = pathLength(b) / pathLength(flat[i]!);
      if (b.attach <= 0.5) expect(ratio).toBeCloseTo(0.3, 5);
      if (b.attach >= 0.7) expect(ratio).toBeCloseTo(1, 5);
    });
    expect(shaped.some((b) => b.attach < 0.5) && shaped.some((b) => b.attach > 0.7)).toBe(true);
  });

  it('the angle curve changes child angles by attach position', () => {
    const flat = firstLevel(grow());
    for (const b of flat) expect(angleOf(b)).toBeCloseTo(60, 4);
    // Drooping at the base (1.5 x 60 = 90 degrees), pointing up at the tip (0.5 x 60 = 30 degrees).
    const shaped = firstLevel(grow({ angleProfile: [{ t: 0, value: 1.5 }, { t: 1, value: 0.5 }] }));
    for (const b of shaped) expect(angleOf(b)).toBeCloseTo(60 * (1.5 - b.attach), 4);
  });

  it('the angle never exceeds 180 degrees', () => {
    const shaped = firstLevel(grow({ angle: 120, angleProfile: [{ t: 0, value: 3 }] }));
    for (const b of shaped) expect(angleOf(b)).toBeCloseTo(180, 3);
  });

  it('flat curves (multiplier 1) grow exactly the tree without curves', () => {
    const flat = [{ t: 0, value: 1 }];
    for (const seed of [1, 4, 42]) {
      expect(hashPlantData(grow({ lengthProfile: flat, angleProfile: flat }, seed))).toBe(hashPlantData(grow({}, seed)));
    }
  });

  it('curves on a deeper level shape that level only', () => {
    const base = { schemaVersion: 4, habit: 'tree' as const, tree: { trunk: { bend: 0 }, branches: [level, { count: 3, lengthVariation: 0 }] } };
    const plain = generatePlant(parseDefinition(base), 2).skeleton.branches;
    const shaped = generatePlant(
      parseDefinition({ ...base, tree: { ...base.tree, branches: [level, { count: 3, lengthVariation: 0, lengthProfile: [{ t: 0, value: 0.5 }] }] } }),
      2,
    ).skeleton.branches;
    plain.forEach((b, i) => {
      const ratio = pathLength(shaped[i]!) / pathLength(b);
      expect(ratio).toBeCloseTo(b.level === 2 ? 0.5 : 1, 5);
    });
  });

  it('a cone length curve (what a v2 conifer migrates to) shrinks trunk branches towards the top', () => {
    const cone = firstLevel(grow({ start: 0.2, lengthProfile: [{ t: 0.2, value: 1 }, { t: 0.92, value: 0.1 }, { t: 1, value: 0.1 }] }));
    for (let i = 1; i < cone.length; i++) expect(pathLength(cone[i]!)).toBeLessThan(pathLength(cone[i - 1]!));
    expect(pathLength(cone.at(-1)!)).toBeLessThan(pathLength(cone[0]!) * 0.3);
  });
});
