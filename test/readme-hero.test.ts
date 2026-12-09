import { describe, expect, it } from 'vitest';
import { cameraAt, DURATION, FPS, FRAMES, layout, RING, seasonAt, shownHeight, windTimeAt } from '../scripts/readme-hero/timeline';

const close = (a: number[], b: number[]) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i]!, 9));

describe('README hero timeline', () => {
  it('is a loop of at most 10 seconds at 60 fps', () => {
    expect(DURATION).toBeLessThanOrEqual(10);
    expect(FPS).toBe(60);
    expect(FRAMES).toBe(DURATION * FPS);
  });

  it('loops seamlessly: camera, Season and Wind at the end equal the start', () => {
    const a = cameraAt(0);
    const b = cameraAt(DURATION);
    close(a.position, b.position);
    close(a.target, b.target);
    expect(seasonAt(DURATION)).toBeCloseTo(seasonAt(0), 9);
    expect(windTimeAt(DURATION)).toBeCloseTo(windTimeAt(0), 9);
  });

  it('turns the camera a whole way round once per loop', () => {
    const half = cameraAt(DURATION / 2).target;
    const start = cameraAt(0).target;
    expect(half[0]).toBeCloseTo(-start[0], 9);
    expect(half[2]).toBeCloseTo(-start[2], 9);
  });

  it('moves smoothly from frame to frame', () => {
    for (let i = 0; i < FRAMES; i++) {
      const a = cameraAt(i / FPS).target;
      const b = cameraAt((i + 1) / FPS).target;
      expect(Math.hypot(a[0] - b[0], a[2] - b[2])).toBeLessThan(0.2);
      const ds = Math.abs(seasonAt((i + 1) / FPS) - seasonAt(i / FPS));
      expect(Math.min(ds, 1 - ds)).toBeLessThan(0.002);
    }
  });

  it('keeps the Season in [0, 1)', () => {
    for (let i = 0; i <= FRAMES; i++) {
      const s = seasonAt(i / FPS);
      expect(s).toBeGreaterThanOrEqual(0);
      expect(s).toBeLessThan(1);
    }
  });

  it('places every plant on its ring, facing the middle', () => {
    const { trees, inner } = layout(29, 8);
    expect(trees).toHaveLength(29);
    expect(inner).toHaveLength(8);
    for (const spot of trees) expect(Math.hypot(spot.x, spot.z)).toBeGreaterThanOrEqual(RING.trees.radius - 1e-9);
    for (const spot of inner) {
      expect(Math.hypot(spot.x, spot.z)).toBeCloseTo(RING.inner.radius, 9);
      // Local +z turned by `facing` points back to the origin.
      const fx = Math.sin(spot.facing);
      const fz = Math.cos(spot.facing);
      expect(fx * -spot.x + fz * -spot.z).toBeCloseTo(Math.hypot(spot.x, spot.z), 9);
    }
  });

  it('squeezes tree heights into one frame, keeping their order', () => {
    expect(shownHeight(2)).toBe(6);
    expect(shownHeight(100)).toBe(13);
    expect(shownHeight(10)).toBeLessThan(shownHeight(30));
  });
});
