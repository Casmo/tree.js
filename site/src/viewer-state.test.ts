import { describe, expect, it } from 'vitest';
import { growthLabel, newSeed, parseViewerState, seasonLabel, snowLabel, viewerSearch } from './viewer-state';

describe('Viewer state', () => {
  it('defaults to the remembered Style, Seed 1, fully grown, summer, midday, with Wind and Fruit and no snow', () => {
    expect(parseViewerState('', { species: 'oak', style: 'painterly' })).toEqual({
      species: 'oak',
      style: 'painterly',
      seed: 1,
      growth: 1,
      season: 0.37,
      timeOfDay: 12,
      wind: true,
      fruit: true,
      flowers: true,
      snow: 0,
      host: 'wall',
      mode: 'auto',
    });
  });

  it('reads every value from the query string, an explicit ?style= over the remembered Style', () => {
    const search = '?style=low-poly&seed=4242&growth=0.25&season=0.8&time=6.5&wind=0&fruit=0&flowers=0&snow=0.6&host=tree&mode=trail';
    expect(parseViewerState(search, { species: 'apple', style: 'painterly' })).toEqual({
      species: 'apple',
      style: 'low-poly',
      seed: 4242,
      growth: 0.25,
      season: 0.8,
      timeOfDay: 6.5,
      wind: false,
      fruit: false,
      flowers: false,
      snow: 0.6,
      host: 'tree',
      mode: 'trail',
    });
  });

  it('clamps Growth, Time of Day and snow, and wraps Season around the year, like the library', () => {
    const page = { species: 'oak', style: 'realistic' } as const;
    expect(parseViewerState('?growth=1.7&season=1.25&time=30&snow=4', page)).toMatchObject({ growth: 1, season: 0.25, timeOfDay: 24, snow: 1 });
    expect(parseViewerState('?growth=-2&season=-0.25&time=-3&snow=-1', page)).toMatchObject({ growth: 0, season: 0.75, timeOfDay: 0, snow: 0 });
    // Season 1 is the last day of winter, not wrapped to spring (as Tree.season).
    expect(parseViewerState('?season=1', page).season).toBe(1);
  });

  it('falls back to the defaults for unknown or broken values', () => {
    const page = { species: 'oak', style: 'stylized' } as const;
    expect(parseViewerState('?style=neon&seed=abc&growth=&season=NaN&time=noon&wind=yes&fruit=2&flowers=on&snow=Infinity&host=roof&mode=fly', page)).toEqual(
      parseViewerState('', page),
    );
  });

  it('keeps Seeds to whole, non-negative numbers', () => {
    const page = { species: 'oak', style: 'stylized' } as const;
    expect(parseViewerState('?seed=12.9', page).seed).toBe(12);
    expect(parseViewerState('?seed=-5', page).seed).toBe(1);
    expect(parseViewerState('?seed=0', page).seed).toBe(0);
  });

  it('serialises to a short query string: always the Style, other values only when they differ from the default', () => {
    expect(viewerSearch(parseViewerState('', { species: 'oak', style: 'realistic' }))).toBe('?style=realistic');
    const state = { species: 'apple', style: 'low-poly', seed: 4242, growth: 0.25, season: 0.8, timeOfDay: 6.5, wind: false, fruit: false, flowers: false, snow: 0.6, host: 'trellis', mode: 'climb' } as const;
    expect(viewerSearch(state)).toBe('?style=low-poly&seed=4242&growth=0.25&season=0.8&time=6.5&wind=0&fruit=0&flowers=0&snow=0.6&host=trellis&mode=climb');
  });

  it('rounds slider values in the query string', () => {
    const state = { ...parseViewerState('', { species: 'oak', style: 'realistic' }), growth: 1 / 3, season: 0.123456 };
    expect(viewerSearch(state)).toBe('?style=realistic&growth=0.333&season=0.123');
  });

  it('restores the same state from its query string, whatever the remembered Style', () => {
    const state = { species: 'birch', style: 'enchanted', seed: 77, growth: 0.5, season: 0.9, timeOfDay: 21, wind: true, fruit: false, flowers: true, snow: 0.3, host: 'tree', mode: 'trail' } as const;
    expect(parseViewerState(viewerSearch(state), { species: 'birch', style: 'realistic' })).toEqual(state);
  });

  it('New Seed picks another whole Seed from 1 to 99999, never the current one', () => {
    expect(newSeed(1, () => 0.5)).toBe(50000);
    expect(newSeed(1, () => 0)).toBe(2);
    expect(newSeed(50000, () => 0.5)).toBe(50001);
    expect(newSeed(99999, () => 0.99999999)).toBe(1);
  });

  it('names the Growth and Season the sliders show', () => {
    expect([0, 0.004, 0.4, 0.996, 1].map(growthLabel)).toEqual(['Sapling', 'Sapling', '40% grown', 'Fully grown', 'Fully grown']);
    expect([0, 0.2, 0.25, 0.37, 0.5, 0.74, 0.75, 1].map(seasonLabel)).toEqual(['Spring', 'Spring', 'Summer', 'Summer', 'Autumn', 'Autumn', 'Winter', 'Winter']);
  });

  it('names the Snow Cover amount for its slider', () => {
    expect([0, 0.004, 0.25, 0.6, 0.996, 1].map(snowLabel)).toEqual(['No snow', 'No snow', '25% snow', '60% snow', 'Full snow', 'Full snow']);
  });
});
