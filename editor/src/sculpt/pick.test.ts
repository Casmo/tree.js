import { describe, expect, it } from 'vitest';
import { Quaternion, Vector3 } from 'three/webgpu';
import { createTree, parseDefinition, type PlantDefinition } from '@casmo/tree.js';
import { brushBranches, dragTurn, nearestBranch } from './pick';

/** The generated data of a tree (public API: what `createTree` grows). */
const treeData = (definition: PlantDefinition, seed: number) => createTree(definition, { seed }).data;

const def = parseDefinition({ schemaVersion: 2 });
const { branches } = treeData(def, 3).skeleton;

describe('picking parts of the tree', () => {
  it('a point on the bark of a branch picks that branch', () => {
    for (const path of ['0', '0.2', '0.3.1']) {
      const branch = branches.find((b) => b.path === path)!;
      const [a, b] = [branch.points[1]!, branch.points[2]!];
      const mid = new Vector3(...a.position).lerp(new Vector3(...b.position), 0.5);
      const along = new Vector3(...b.position).sub(new Vector3(...a.position)).normalize();
      const side = new Vector3(0, 0, 1).cross(along).normalize().multiplyScalar(a.radius * 0.9);
      expect(nearestBranch(branches, mid.add(side).toArray())).toBe(path);
    }
  });

  it('a point on the bark of a Root picks nothing: Roots cannot be Sculpted, and their Stem is not picked through them', () => {
    const rooted = parseDefinition({ schemaVersion: 3, roots: { count: 5 } });
    const { branches: wood, roots } = treeData(rooted, 3).skeleton;
    expect(roots.length).toBe(5);
    for (const root of roots) {
      const [a, b] = [root.points[1]!, root.points[2]!];
      const mid = new Vector3(...a.position).lerp(new Vector3(...b.position), 0.5);
      const up = new Vector3(0, a.radius * 0.9, 0);
      expect(nearestBranch(wood, mid.add(up).toArray(), roots)).toBeNull();
    }
    // The Stem's own bark, above the Roots, still picks the Stem.
    const stem = wood.find((b) => b.path === '0')!;
    const high = new Vector3(...stem.points[2]!.position).add(new Vector3(stem.points[2]!.radius, 0, 0));
    expect(nearestBranch(wood, high.toArray(), roots)).toBe('0');
  });

  it('the leaf brush reaches the leaf-bearing branches near the point', () => {
    const twig = branches.find((b) => b.level === def.tree.branches.length)!;
    const tip = twig.points.at(-1)!.position;
    expect(brushBranches(branches, def.tree.branches.length, tip, 0.01)).toEqual([twig.path]);
    const wide = brushBranches(branches, def.tree.branches.length, tip, 100);
    expect(wide.length).toBe(branches.filter((b) => b.level === def.tree.branches.length).length);
    expect(brushBranches(branches, def.tree.branches.length, [100, 100, 100], 1)).toEqual([]);
  });

  it('dragging a point of a branch turns the branch about its base (Shift: also stretches)', () => {
    const turn = dragTurn([1, 1, 1], [2, 1, 1], [1, 3, 1], false);
    const q = new Quaternion(...turn.rotation);
    expect(new Vector3(1, 0, 0).applyQuaternion(q).distanceTo(new Vector3(0, 1, 0))).toBeLessThan(1e-9);
    expect(turn.scale).toBe(1);
    expect(dragTurn([1, 1, 1], [2, 1, 1], [1, 3, 1], true).scale).toBeCloseTo(2);
  });
});
