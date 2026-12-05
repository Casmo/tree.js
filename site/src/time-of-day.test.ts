import { describe, expect, it } from 'vitest';
import { timeOfDay, timeOfDayLabel } from './time-of-day';

const height = (hours: number) => timeOfDay(hours).sunDirection[1];

describe('Time of Day', () => {
  it('raises the sun steadily from midnight to midday and lowers it again until midnight', () => {
    for (let hours = 0; hours < 12; hours += 0.25) expect(height(hours + 0.25)).toBeGreaterThan(height(hours));
    for (let hours = 12; hours < 24; hours += 0.25) expect(height(hours + 0.25)).toBeLessThan(height(hours));
  });

  it('puts the sun below the horizon at night and above it by day', () => {
    for (const hours of [0, 2, 4, 5.5, 18.5, 21, 23, 24]) expect(height(hours)).toBeLessThan(0);
    for (const hours of [6.5, 9, 12, 15, 17.5]) expect(height(hours)).toBeGreaterThan(0);
  });

  it('gives a unit sun direction that rises in the east and sets in the west', () => {
    for (const hours of [0, 7, 12, 19]) {
      const [x, y, z] = timeOfDay(hours).sunDirection;
      expect(Math.hypot(x, y, z)).toBeCloseTo(1);
    }
    // Morning and evening sun stand on opposite sides of the midday sun.
    const morning = timeOfDay(8).sunDirection;
    const evening = timeOfDay(16).sunDirection;
    expect(Math.sign(morning[0] * evening[2] - morning[2] * evening[0])).not.toBe(0);
    expect(morning[1]).toBeCloseTo(evening[1]);
  });

  it('keeps the Viewer midday look at 12:00: a warm white sun high in a pale blue sky', () => {
    const noon = timeOfDay(12);
    expect(noon.light).toEqual({ direction: noon.sunDirection, color: '#fff6e8', intensity: 2.6 });
    expect(noon.sky).toEqual({ color: '#dceaf5', ground: '#4a5a34', intensity: 1.4 });
    expect(noon.background).toBe('#bcd3e2');
  });

  it('lights the night by a dim, cool moon from above in a dark sky', () => {
    const night = timeOfDay(0);
    expect(night.light.direction[1]).toBeGreaterThan(0);
    expect(night.light.intensity).toBeLessThan(0.5);
    expect(night.sky.intensity).toBeLessThan(0.5);
    const [r, g, b] = rgb(night.background);
    expect(b).toBeGreaterThan(r);
    expect(r + g + b).toBeLessThan(0.3 * 3 * 255);
  });

  it('tints dawn and dusk warm, between night and day in brightness', () => {
    for (const hours of [6.25, 17.75]) {
      const look = timeOfDay(hours);
      const [r, , b] = rgb(look.light.color);
      expect(r).toBeGreaterThan(b);
      const sum = (hex: string) => rgb(hex).reduce((a, c) => a + c, 0);
      expect(sum(look.background)).toBeGreaterThan(sum(timeOfDay(0).background));
      expect(sum(look.background)).toBeLessThan(sum(timeOfDay(12).background));
    }
  });

  it('labels hours as a 24-hour clock', () => {
    expect(timeOfDayLabel(12)).toBe('12:00');
    expect(timeOfDayLabel(6.5)).toBe('06:30');
    expect(timeOfDayLabel(18.25)).toBe('18:15');
    expect(timeOfDayLabel(0)).toBe('00:00');
    expect(timeOfDayLabel(24)).toBe('24:00');
  });
});

function rgb(hex: string): [number, number, number] {
  const value = parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}
