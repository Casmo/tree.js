import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextStyle, startAutoCycle, watchFirstInteraction } from './showcase-cycle';

describe('nextStyle', () => {
  it('steps through the Styles in the library order and wraps around', () => {
    expect(nextStyle('low-poly')).toBe('stylized');
    expect(nextStyle('realistic')).toBe('painterly');
    expect(nextStyle('stylized-painterly')).toBe('low-poly');
  });
});

describe('the Showcase auto-cycle', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('shows the next Style every interval, starting from the given Style', async () => {
    const shown: string[] = [];
    const cycle = startAutoCycle({ start: 'realistic', interval: 8000, show: (style) => void shown.push(style) });
    expect(cycle.running).toBe(true);
    await vi.advanceTimersByTimeAsync(7999);
    expect(shown).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(shown).toEqual(['painterly']);
    await vi.advanceTimersByTimeAsync(8000 * 2);
    expect(shown).toEqual(['painterly', 'enchanted', 'stylized-painterly']);
  });

  it('counts the interval from when a Style is on show, so a slow switch never piles up', async () => {
    const shown: string[] = [];
    const cycle = startAutoCycle({
      start: 'low-poly',
      interval: 1000,
      show: (style) => {
        shown.push(style);
        return new Promise((resolve) => setTimeout(resolve, 5000));
      },
    });
    await vi.advanceTimersByTimeAsync(1000 + 5000 + 999);
    expect(shown).toEqual(['stylized']);
    await vi.advanceTimersByTimeAsync(1);
    expect(shown).toEqual(['stylized', 'realistic']);
    cycle.stop();
  });

  it('stops for good: no more Styles once stopped, also not after a switch in progress', async () => {
    const shown: string[] = [];
    let finish = () => {};
    const cycle = startAutoCycle({ start: 'low-poly', interval: 1000, show: (style) => new Promise<void>((resolve) => ((finish = resolve), shown.push(style))) });
    await vi.advanceTimersByTimeAsync(1000);
    cycle.stop();
    finish();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(shown).toEqual(['stylized']);
    expect(cycle.running).toBe(false);
  });

  it('keeps going when showing a Style fails', async () => {
    const shown: string[] = [];
    const cycle = startAutoCycle({ start: 'low-poly', interval: 1000, show: (style) => (shown.push(style), Promise.reject(new Error('lost'))) });
    await vi.advanceTimersByTimeAsync(2000);
    expect(shown).toEqual(['stylized', 'realistic']);
    cycle.stop();
  });
});

describe('watchFirstInteraction', () => {
  for (const type of ['pointerdown', 'touchstart', 'keydown', 'wheel']) {
    it(`calls back once on the first ${type}`, () => {
      const target = new EventTarget();
      const calls: string[] = [];
      watchFirstInteraction(target, (event) => calls.push(event.type));
      target.dispatchEvent(new Event(type));
      target.dispatchEvent(new Event('keydown'));
      expect(calls).toEqual([type]);
    });
  }

  it('ignores a pointer that only moves (hovering a tree is not a pick)', () => {
    const target = new EventTarget();
    const calls: string[] = [];
    watchFirstInteraction(target, (event) => calls.push(event.type));
    target.dispatchEvent(new Event('pointermove'));
    target.dispatchEvent(new Event('mousemove'));
    expect(calls).toEqual([]);
  });

  it('can be cancelled before any interaction', () => {
    const target = new EventTarget();
    const calls: string[] = [];
    const cancel = watchFirstInteraction(target, (event) => calls.push(event.type));
    cancel();
    target.dispatchEvent(new Event('keydown'));
    expect(calls).toEqual([]);
  });
});
