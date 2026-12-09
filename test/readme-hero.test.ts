import { describe, expect, it } from 'vitest';
import { BED, cameraAt, DURATION, FPS, FRAMES, growthAt, layout, seasonAt, shownHeight, windTimeAt } from '../scripts/readme-hero/timeline';

const close = (a: number[], b: number[]) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i]!, 9));

describe('README hero timeline', () => {
  it('is a slow loop at 60 fps', () => {
    expect(DURATION).toBeGreaterThanOrEqual(15);
    expect(FPS).toBe(60);
    expect(FRAMES).toBe(DURATION * FPS);
  });

  it('keeps the camera still, in front of the garden, looking at it', () => {
    const pose = cameraAt();
    close(pose.position, [...BED.camera.position]);
    expect(pose.position[2]).toBeGreaterThan(BED.innerRow);
    expect(pose.target[2]).toBeLessThan(pose.position[2]);
  });

  it('loops seamlessly: Growth, Season and Wind at the end equal the start', () => {
    for (const order of [0, 0.5, 1]) {
      expect(growthAt(0, order)).toBe(0);
      expect(growthAt(DURATION, order)).toBe(0);
    }
    expect(seasonAt(DURATION)).toBeCloseTo(seasonAt(0), 9);
    expect(windTimeAt(DURATION)).toBeCloseTo(windTimeAt(0), 9);
  });

  it('grows every plant to full size and holds it through summer and autumn', () => {
    for (const order of [0, 0.5, 1]) {
      expect(growthAt(DURATION * 0.5, order)).toBeCloseTo(1, 9);
      expect(growthAt(DURATION * 0.75, order)).toBeCloseTo(1, 9);
    }
    // The back rows (order 0) lead the front row (order 1).
    expect(growthAt(3, 0)).toBeGreaterThan(growthAt(3, 1));
  });

  it('runs one whole year, growing in spring and taking the garden back in winter', () => {
    // Season 0.25 is spring, 0.95 deep winter (see the Season ranges in GLOSSARY.md).
    const firstGrowth = Array.from({ length: FRAMES }, (_, i) => i / FPS).find((t) => growthAt(t) > 0)!;
    expect(seasonAt(firstGrowth)).toBeLessThan(0.25);
    const lastGrowth = Array.from({ length: FRAMES }, (_, i) => i / FPS)
      .reverse()
      .find((t) => growthAt(t, 1) > 0)!;
    expect(seasonAt(lastGrowth)).toBeLessThan(0.15);
  });

  it('changes smoothly from frame to frame', () => {
    for (let i = 0; i < FRAMES; i++) {
      const t = i / FPS;
      const ds = Math.abs(seasonAt(t + 1 / FPS) - seasonAt(t));
      expect(Math.min(ds, 1 - ds)).toBeLessThan(0.002);
      for (const order of [0, 1]) expect(Math.abs(growthAt(t + 1 / FPS, order) - growthAt(t, order))).toBeLessThan(0.02);
    }
  });

  it('keeps the Season in [0, 1)', () => {
    for (let i = 0; i <= FRAMES; i++) {
      const s = seasonAt(i / FPS);
      expect(s).toBeGreaterThanOrEqual(0);
      expect(s).toBeLessThan(1);
    }
  });

  it('places the trees in rows behind the Shrubs and Climbers, every plant facing the camera', () => {
    const { trees, inner } = layout(29, 8);
    expect(trees).toHaveLength(29);
    expect(inner).toHaveLength(8);
    // Rows run back to front.
    for (let i = 1; i < trees.length; i++) expect(trees[i]!.order).toBeGreaterThanOrEqual(trees[i - 1]!.order);
    for (const spot of inner) expect(spot.z).toBeGreaterThan(Math.max(...trees.map((s) => s.z)));
    const [cx, , cz] = BED.camera.position;
    for (const spot of [...trees, ...inner]) {
      // Local +z turned by `facing` points at the camera.
      const fx = Math.sin(spot.facing);
      const fz = Math.cos(spot.facing);
      expect(fx * (cx - spot.x) + fz * (cz - spot.z)).toBeCloseTo(Math.hypot(cx - spot.x, cz - spot.z), 9);
    }
  });

  it('squeezes tree heights into one frame, keeping their order', () => {
    expect(shownHeight(2)).toBe(6);
    expect(shownHeight(100)).toBe(13);
    expect(shownHeight(10)).toBeLessThan(shownHeight(30));
  });
});
