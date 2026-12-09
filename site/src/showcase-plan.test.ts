import { STYLE_NAMES } from '@casmo/tree.js';
import { SPECIES_BY_NAME, SPECIES_NAMES } from '@casmo/tree.js/species';
import { describe, expect, it } from 'vitest';
import { FULL_TIER, LIGHT_TIER, SHOWCASE_DRESSING, SHOWCASE_SHRUBS, SHOWCASE_SPECIES, showcaseBackdrop, showcaseLayout, showcaseOpens, showcaseSceneEffects, showcaseShrubLayout, showcaseTier, showcaseTreeHref } from './showcase-plan';

const SPECIES_IDS = SPECIES_NAMES.map((name) => SPECIES_BY_NAME[name].id);

describe('the Showcase layout', () => {
  it('mixes broadleaf and conifer Species that all exist', () => {
    expect(SHOWCASE_SPECIES.length).toBeGreaterThanOrEqual(6);
    for (const id of SHOWCASE_SPECIES) expect(SPECIES_IDS).toContain(id);
    const forms = new Set(SHOWCASE_SPECIES.map((id) => SPECIES_NAMES.map((n) => SPECIES_BY_NAME[n]).find((s) => s.id === id)!).map((s) => (s.habit === 'tree' ? s.form : s.habit)));
    expect(forms).toEqual(new Set(['broadleaf', 'conifer']));
  });

  it('places the tier’s number of trees, every Showcase Species among them, with unique ids', () => {
    const layout = showcaseLayout({ trees: 48 });
    expect(layout).toHaveLength(48);
    expect(new Set(layout.map((spot) => spot.species))).toEqual(new Set(SHOWCASE_SPECIES));
    expect(new Set(layout.map((spot) => spot.id)).size).toBe(48);
  });

  it('keeps the trees apart, in a grove around the origin (in tree heights)', () => {
    const layout = showcaseLayout({ trees: 48 });
    for (const [i, a] of layout.entries()) {
      expect(Math.hypot(a.x, a.z)).toBeLessThan(3);
      for (const b of layout.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(0.3);
    }
  });

  it('is the same every time, and a smaller tier is a smaller grove', () => {
    expect(showcaseLayout({ trees: 48 })).toEqual(showcaseLayout({ trees: 48 }));
    const radius = (trees: number) => Math.max(...showcaseLayout({ trees }).map((spot) => Math.hypot(spot.x, spot.z)));
    expect(radius(16)).toBeLessThan(radius(48));
    expect(showcaseLayout({ trees: 16 })).toHaveLength(16);
  });
});

const habitOf = (id: string) => SPECIES_NAMES.map((n) => SPECIES_BY_NAME[n]).find((s) => s.id === id)?.habit;

describe('the Shrub Forest beside the trees', () => {
  it('draws Shrub Species in every tier', () => {
    expect(SHOWCASE_SHRUBS.length).toBeGreaterThanOrEqual(1);
    for (const id of SHOWCASE_SHRUBS) expect(habitOf(id)).toBe('shrub');
    expect(FULL_TIER.shrubs).toBeGreaterThan(0);
    expect(LIGHT_TIER.shrubs).toBeGreaterThan(0);
    expect(LIGHT_TIER.shrubs).toBeLessThan(FULL_TIER.shrubs);
  });

  it('places the tier’s number of Shrubs in a belt at the grove’s edge (in the gaps of its grid), every Shrub Species among them, with ids unlike the trees’', () => {
    const trees = showcaseLayout({ trees: 48 });
    const shrubs = showcaseShrubLayout({ shrubs: 24, trees: 48 });
    expect(shrubs).toHaveLength(24);
    expect(new Set(shrubs.map((spot) => spot.species))).toEqual(new Set(SHOWCASE_SHRUBS));
    const ids = new Set([...trees, ...shrubs].map((spot) => spot.id));
    expect(ids.size).toBe(48 + 24);
    const radius = Math.max(...trees.map((spot) => Math.hypot(spot.x, spot.z)));
    for (const shrub of shrubs) {
      // At the edge, where the camera sees them past the crowns: not deep inside, not far out.
      expect(Math.hypot(shrub.x, shrub.z)).toBeGreaterThan(radius - 0.6);
      expect(Math.hypot(shrub.x, shrub.z)).toBeLessThan(radius + 0.6);
      // Clear of every trunk (a fifth of a tree height), so a Shrub never grows through a tree.
      for (const tree of trees) expect(Math.hypot(shrub.x - tree.x, shrub.z - tree.z)).toBeGreaterThan(0.2);
      for (const other of shrubs) if (other !== shrub) expect(Math.hypot(shrub.x - other.x, shrub.z - other.z)).toBeGreaterThan(0.2);
    }
    // All the way round the grove, not bunched on one side.
    const sides = new Set(shrubs.map((spot) => Math.floor(((Math.atan2(spot.z, spot.x) + Math.PI) / (Math.PI * 2)) * 4) % 4));
    expect(sides.size).toBe(4);
  });

  it('is the same every time', () => {
    expect(showcaseShrubLayout({ shrubs: 10, trees: 18 })).toEqual(showcaseShrubLayout({ shrubs: 10, trees: 18 }));
  });
});

describe('the Climber-dressed trees', () => {
  it('dress some Showcase tree Species, each with a Climber Species', () => {
    const dressed = Object.keys(SHOWCASE_DRESSING);
    expect(dressed.length).toBeGreaterThanOrEqual(2);
    expect(dressed.length).toBeLessThan(SHOWCASE_SPECIES.length);
    for (const [tree, climber] of Object.entries(SHOWCASE_DRESSING)) {
      expect(SHOWCASE_SPECIES).toContain(tree);
      expect(habitOf(climber)).toBe('climber');
    }
  });

  it('a click opens the Species of the plant clicked: the riding Climber’s, or its Host Tree’s on the trunk and crown', () => {
    const oak = { id: 't0', species: 'oak', x: 0, z: 0, rotation: 0, scale: 1 } as const;
    expect(SHOWCASE_DRESSING.oak).toBe('common-ivy');
    expect(showcaseOpens(oak, 'climber')).toBe('common-ivy');
    expect(showcaseOpens(oak, 'tree')).toBe('oak');
    expect(showcaseOpens({ ...oak, species: 'hydrangea' }, 'shrub')).toBe('hydrangea');
    // An undressed tree never opens a Climber (no Climber is drawn there).
    expect(showcaseOpens({ ...oak, species: 'cherry' }, 'climber')).toBe('cherry');
  });
});

describe('the Showcase Scene Effects', () => {
  it('on the full tier: the Style’s suggestion with fog, AO and bloom, plus god rays for every Style', () => {
    const effects = showcaseSceneEffects('realistic', FULL_TIER, 4);
    expect(effects.ao).toBeDefined();
    expect(effects.bloom).toBeDefined();
    expect(effects.godrays).toBeDefined();
    expect(effects.fog).toMatchObject({ near: 15, far: 140 });
    for (const style of STYLE_NAMES) {
      const all = showcaseSceneEffects(style, FULL_TIER, 10);
      expect(all.fog, style).toBeDefined();
      expect(all.ao, style).toBeDefined();
      expect(all.godrays, style).toBeDefined();
      expect(all.bloom, style).toBeDefined();
    }
  });

  it('scales the fog distances with the trees (a quarter of the tree height per suggested metre)', () => {
    const effects = showcaseSceneEffects('realistic', FULL_TIER, 4);
    expect(effects.fog).toMatchObject({ near: 15, far: 140, mist: { height: 2, near: 10, far: 60, farLayer: { near: 40, far: 200 } } });
    const small = showcaseSceneEffects('realistic', FULL_TIER, 2);
    expect(small.fog).toMatchObject({ near: 7.5, far: 70, mist: { height: 1, near: 5, far: 30, farLayer: { near: 20, far: 100 } } });
  });

  it('gives a coloured fog the sky colour, so the ground melts into the sky', () => {
    expect(showcaseSceneEffects('enchanted', FULL_TIER, 4).fog!.color).toBe(showcaseBackdrop('enchanted').sky);
    expect(showcaseSceneEffects('whimsical', FULL_TIER, 4).fog!.color).toBe(showcaseBackdrop('whimsical').sky);
    expect(showcaseSceneEffects('realistic', FULL_TIER, 4).fog!.color).toBeUndefined();
  });

  it('leaves out what the tier switches off', () => {
    const light = showcaseSceneEffects('realistic', { ...FULL_TIER, ao: false, godrays: false }, 10);
    expect(light.ao).toBeUndefined();
    expect(light.godrays).toBeUndefined();
    expect(light.fog).toBeDefined();
  });
});

describe('the Showcase backdrop', () => {
  it('is dark for Enchanted (made for night scenes) and a day sky otherwise', () => {
    const lum = (hex: string) => parseInt(hex.slice(1, 3), 16) + parseInt(hex.slice(3, 5), 16) + parseInt(hex.slice(5, 7), 16);
    expect(lum(showcaseBackdrop('enchanted').sky)).toBeLessThan(200);
    expect(lum(showcaseBackdrop('realistic').sky)).toBeGreaterThan(400);
  });
});

describe('a tree’s link', () => {
  it('is its Species Page in the current Style, relative to the home page', () => {
    expect(showcaseTreeHref('douglas-fir', 'whimsical')).toBe('plants/douglas-fir/?style=whimsical');
  });
});

describe('the Showcase tier for a device', () => {
  const desktop = { width: 1440, height: 900, cores: 8, memory: 8, saveData: false, reducedMotion: false };

  it('draws the full Showcase on a desktop', () => {
    expect(showcaseTier(desktop)).toEqual(FULL_TIER);
    expect(showcaseTier({ width: 1024, height: 700, reducedMotion: false })).toMatchObject({ name: 'full', trees: 48 });
  });

  it('picks the lighter tier on a phone, portrait or landscape: fewer trees, Detail Levels, no AO or god rays', () => {
    for (const phone of [
      { width: 390, height: 844 },
      { width: 844, height: 390 },
      { width: 360, height: 640 },
    ]) {
      const tier = showcaseTier({ ...desktop, ...phone });
      expect(tier).toMatchObject({ name: 'light', ao: false, godrays: false, detailLevels: true, autoCycle: true, drift: true });
      expect(tier.trees).toBeGreaterThanOrEqual(12);
      expect(tier.trees).toBeLessThanOrEqual(FULL_TIER.trees / 2);
      expect(tier.maxPixelRatio).toBeLessThan(FULL_TIER.maxPixelRatio);
    }
  });

  it('keeps the full tier on a tablet-sized screen', () => {
    expect(showcaseTier({ ...desktop, width: 820, height: 1180 }).name).toBe('full');
  });

  it('picks the lighter tier on a weak device or when the visitor saves data, whatever the screen', () => {
    expect(showcaseTier({ ...desktop, cores: 2 }).name).toBe('light');
    expect(showcaseTier({ ...desktop, memory: 2 }).name).toBe('light');
    expect(showcaseTier({ ...desktop, saveData: true }).name).toBe('light');
    expect(showcaseTier({ ...desktop, cores: 4, memory: 4 }).name).toBe('full');
  });

  it('turns auto-cycling and camera drift off for reduced motion, in either tier', () => {
    expect(showcaseTier({ ...desktop, reducedMotion: true })).toEqual({ ...FULL_TIER, autoCycle: false, drift: false });
    expect(showcaseTier({ ...desktop, width: 390, height: 844, reducedMotion: true })).toMatchObject({ name: 'light', autoCycle: false, drift: false });
  });
});
