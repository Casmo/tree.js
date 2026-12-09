// The garden promo video (scripts/promo-garden): its looping camera spline, the camera path, the framing per
// aspect ratio, the end card and the output formats. The video must loop seamlessly and fit X, Instagram and
// LinkedIn.
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { ASSETS, assetPath } from '../scripts/promo-garden/assets.mjs';
import { FORMATS, parseFormats } from '../scripts/promo-garden/formats.mjs';
import { CAMERA_KEYS, CAMERA_TURNS, cameraAt, DURATION, endCard, FOV, FPS, FRAMES, framing, loopSpline } from '../scripts/promo-garden/timeline';

describe('loopSpline', () => {
  const keys = [
    { t: 0, value: 1 },
    { t: 2, value: 4 },
    { t: 7, value: -2 },
  ];

  it('passes through every key', () => {
    const f = loopSpline(keys, 10);
    for (const key of keys) expect(f(key.t)).toBeCloseTo(key.value, 10);
  });

  it('is periodic: the value at t + duration is the value at t (plus wrap)', () => {
    const f = loopSpline(keys, 10);
    const turning = loopSpline(keys, 10, 2 * Math.PI);
    for (const t of [0, 0.5, 3.3, 9.99]) {
      expect(f(t + 10)).toBeCloseTo(f(t), 10);
      expect(turning(t + 10)).toBeCloseTo(turning(t) + 2 * Math.PI, 10);
    }
  });

  it('is smooth across the seam: no jump in value or speed', () => {
    const f = loopSpline(keys, 10, 3);
    const h = 1e-4;
    expect(f(10 - h)).toBeCloseTo(f(10 + h), 3);
    const before = (f(10 - h) - f(10 - 2 * h)) / h;
    const after = (f(10 + 2 * h) - f(10 + h)) / h;
    expect(after).toBeCloseTo(before, 2);
  });

  it('never stops at an inner key (unlike an eased keyframe track)', () => {
    const f = loopSpline([{ t: 0, value: 0 }, { t: 1, value: 1 }, { t: 2, value: 2 }], 3, 3);
    expect((f(1 + 1e-4) - f(1 - 1e-4)) / 2e-4).toBeGreaterThan(0.5);
  });

  it('refuses keys out of order or outside the loop', () => {
    expect(() => loopSpline([{ t: 0, value: 0 }], 10)).toThrow(/two keys/);
    expect(() => loopSpline([{ t: 2, value: 0 }, { t: 1, value: 0 }], 10)).toThrow(/increase/);
    expect(() => loopSpline([{ t: 0, value: 0 }, { t: 10, value: 0 }], 10)).toThrow(/outside/);
  });
});

describe('garden promo camera', () => {
  it('is a 60 s loop at 60 fps', () => {
    expect(DURATION).toBe(60);
    expect(FPS).toBe(60);
    expect(FRAMES).toBe(3600);
  });

  it('comes back to where it started, so the video loops', () => {
    const start = cameraAt(0);
    const end = cameraAt(DURATION);
    for (let c = 0; c < 3; c++) {
      expect(end.position[c]).toBeCloseTo(start.position[c]!, 6);
      expect(end.target[c]).toBeCloseTo(start.target[c]!, 6);
    }
  });

  it('moves smoothly from the last frame into the first', () => {
    const step = 1 / FPS;
    const at = (t: number) => cameraAt(t).position;
    const speed = (a: number[], b: number[]) => Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!, b[2]! - a[2]!) / step;
    const before = speed(at(DURATION - 2 * step), at(DURATION - step));
    const across = speed(at(DURATION - step), at(DURATION));
    const after = speed(at(0), at(step));
    expect(across).toBeCloseTo(before, 1);
    expect(after).toBeCloseTo(across, 1);
  });

  it('turns round the garden CAMERA_TURNS times, always forwards', () => {
    expect(CAMERA_KEYS.every((key, i) => i === 0 || key.angle > CAMERA_KEYS[i - 1]!.angle)).toBe(true);
    expect(CAMERA_KEYS.at(-1)!.angle).toBeLessThan(CAMERA_TURNS * 2 * Math.PI);
  });

  it('keeps out of the garden beds and above the ground', () => {
    for (let frame = 0; frame < FRAMES; frame += 5) {
      const { position } = cameraAt(frame / FPS);
      expect(Math.hypot(position[0], position[2])).toBeGreaterThan(9.5);
      expect(position[1]).toBeGreaterThan(0.8);
    }
  });
});

describe('garden promo framing', () => {
  it('uses the landscape lens for 16:9', () => {
    expect(framing(16 / 9).fov).toBeCloseTo(FOV, 10);
    expect(framing(16 / 9).widen).toBe(1);
    expect(framing(21 / 9).fov).toBeCloseTo(FOV, 10);
  });

  it('widens the lens for a portrait frame and pulls back for square and portrait', () => {
    const square = framing(1);
    const portrait = framing(9 / 16);
    expect(square.widen).toBeGreaterThan(1);
    expect(portrait.widen).toBeGreaterThanOrEqual(square.widen);
    expect(portrait.fov).toBeGreaterThan(square.fov);
    expect(portrait.fov).toBeLessThan(65);
    // A portrait frame still shows at least ~60 % of the landscape frame's horizontal view.
    const width = (aspect: number) => Math.tan((framing(aspect).fov * Math.PI) / 360) * aspect * framing(aspect).widen;
    expect(width(9 / 16) / width(16 / 9)).toBeGreaterThan(0.6);
  });
});

describe('garden promo end card', () => {
  it('shows the package name near the end and never at the seam', () => {
    expect(endCard(0)).toBe(0);
    expect(endCard(DURATION - 1 / FPS)).toBe(0);
    expect(endCard(55)).toBe(1);
    expect(endCard(30)).toBe(0);
  });
});

describe('garden promo formats and assets', () => {
  it('renders for X (16:9), Instagram (9:16) and LinkedIn (1:1) into the repository root', () => {
    expect(FORMATS.x).toEqual({ width: 1920, height: 1080, out: 'garden-x.mp4' });
    expect(FORMATS.instagram).toEqual({ width: 1080, height: 1920, out: 'garden-instagram.mp4' });
    expect(FORMATS.linkedin).toEqual({ width: 1080, height: 1080, out: 'garden-linkedin.mp4' });
  });

  it('keeps the rendered videos out of git (the scripts are committed, the MP4s are not)', () => {
    const files = Object.values(FORMATS).map((format) => format.out);
    const ignored = execFileSync('git', ['check-ignore', '--no-index', ...files], { encoding: 'utf8' }).trim().split('\n');
    expect(ignored).toEqual(files);
  });

  it('picks formats from --format (x by default, a list or all)', () => {
    expect(parseFormats(undefined)).toEqual(['x']);
    expect(parseFormats('linkedin,instagram')).toEqual(['linkedin', 'instagram']);
    expect(parseFormats('all')).toEqual(['x', 'instagram', 'linkedin']);
    expect(() => parseFormats('tiktok')).toThrow(/tiktok.*x, instagram, linkedin/);
  });

  it('downloads its temporary props from Polyfork into a git-ignored folder', () => {
    for (const [name, id] of Object.entries(ASSETS)) {
      expect(id).toMatch(/^[a-z0-9-]+-[0-9a-f]{6}$/);
      expect(assetPath(name)).toBe(`scripts/promo-garden/assets/${name}.glb`);
    }
  });
});
