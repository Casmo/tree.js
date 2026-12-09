import { describe, expect, it } from 'vitest';
import { addClearZone, addPoint, moveClearZone, movePoint, removeClearZone, removePoint, renamePoint, resizeClearZone } from './host-edits';
import type { EditorPoint } from './store';

const presets: EditorPoint[] = [
  { name: 'left', position: [-0.9, 1.8, -0.1] },
  { name: 'point 1', position: [0.9, 1.8, -0.1] },
];

describe('Attachment Point edits (ADR 0038)', () => {
  it('adds a point with a fresh name at a position', () => {
    const points = addPoint(presets, [0.2, 1, -0.1]);
    expect(points).toEqual([...presets, { name: 'point 2', position: [0.2, 1, -0.1] }]);
    expect(addPoint([], [0, 1, 0])).toEqual([{ name: 'point 1', position: [0, 1, 0] }]);
    expect(presets).toHaveLength(2); // never in place
  });

  it('renames a point to a non-empty name no other point has, else keeps it', () => {
    expect(renamePoint(presets, 0, '  nail ')[0]).toEqual({ name: 'nail', position: [-0.9, 1.8, -0.1] });
    expect(renamePoint(presets, 0, '')).toBe(presets);
    expect(renamePoint(presets, 0, 'point 1')).toBe(presets);
    expect(renamePoint(presets, 0, 'left')).toBe(presets);
  });

  it('moves and removes a point', () => {
    expect(movePoint(presets, 1, [0, 2, 0])[1]).toEqual({ name: 'point 1', position: [0, 2, 0] });
    expect(removePoint(presets, 0)).toEqual([presets[1]]);
  });
});

describe('Clear Zone edits (ADR 0031)', () => {
  it('adds a box, moves it, sizes it (> 0) and removes it', () => {
    const zones = addClearZone([], [0, 1, -0.1]);
    expect(zones).toEqual([{ position: [0, 1, -0.1], size: [0.6, 0.6, 0.6] }]);
    expect(moveClearZone(zones, 0, [1, 1, 0])[0]!.position).toEqual([1, 1, 0]);
    expect(resizeClearZone(zones, 0, [1, 0.5, 0.2])[0]!.size).toEqual([1, 0.5, 0.2]);
    expect(resizeClearZone(zones, 0, [1, 0, 0.2])).toBe(zones);
    expect(removeClearZone(zones, 0)).toEqual([]);
  });
});
