import { describe, expect, it } from 'vitest';
import { BARK_TYPES, DEFAULT_CLIMBER_DEFINITION, DEFAULT_DEFINITION, DEFAULT_SHRUB_DEFINITION, FLOWER_TYPES, DEFAULT_LEAF_GROWTH_START, LEAF_TYPES, SPINS, TWIST_STYLES, parseDefinition } from '@casmo/tree.js';
import {
  BRANCH_LEVEL_CURVES,
  CLIMBER_FIELDS,
  TWINING_FIELDS,
  branchLevelFields,
  FLOWER_PALETTES,
  FLOWERS_FIELDS,
  STEMS_CURVES,
  STEMS_FIELDS,
  FRUIT_FIELDS,
  GROUND_TINT_FIELDS,
  INNER_GLOW_FIELDS,
  LEAF_PALETTES,
  MATERIAL_FEATURES,
  PARAMETER_GROUPS,
  ROOTS_FIELDS,
  SEASON_TRACKS,
  type Field,
} from './fields';

/** Every parameter of a Definition as a dotted path; branch levels as "tree.branches.*.<key>", tracks whole. */
function parameterPaths(node: unknown, prefix = ''): string[] {
  if (Array.isArray(node)) {
    if (prefix === 'tree.branches' || prefix === 'shrub.branches') return parameterPaths(node[0], `${prefix}.*`);
    if (prefix === 'shrub.stems.count') return ['shrub.stems.count.0', 'shrub.stems.count.1'];
    if (prefix === 'climber.reach') return ['climber.reach.0', 'climber.reach.1'];
    return [prefix]; // keyframe tracks
  }
  if (typeof node === 'object' && node !== null) {
    return Object.entries(node).flatMap(([key, value]) => parameterPaths(value, prefix ? `${prefix}.${key}` : key));
  }
  return [prefix];
}

/** A Definition with every optional field and block present (Stems, Root Flare, Twist on the trunk and branch levels, Crown Shape curves, Leaf/Bark Type, Ground Tint, Material Features, Flowers, Fruit, Roots). */
const FULL_DEFINITION = parseDefinition({
  ...DEFAULT_DEFINITION,
  species: 'test-oak',
  tree: {
    ...DEFAULT_DEFINITION.tree,
    trunk: { ...DEFAULT_DEFINITION.tree.trunk, stems: 3, spread: 20, gravity: -0.2, twist: 0.3, twists: 3, twistStyle: 'corkscrew', spin: 'clockwise', twistCurve: 0.5, sweep: 0.5, sweeps: 2, flare: 0.5, flareSections: 2 },
    branches: DEFAULT_DEFINITION.tree.branches.map((level) => ({
      ...level,
      twist: 0.3,
      twists: 3,
      twistStyle: 'corkscrew',
      spin: 'clockwise',
      twistCurve: 0.5,
      followTwist: true,
      sweep: 0.5,
      sweeps: 2,
      tipBranches: 2,
      lengthProfile: [{ t: 0, value: 1 }],
      angleProfile: [{ t: 0, value: 1 }],
    })),
    roots: { count: 4, sides: 6, sections: 4 },
  },
  leaves: { ...DEFAULT_DEFINITION.leaves, type: 'lobed', growthStart: 0.3 },
  materials: {
    ...DEFAULT_DEFINITION.materials,
    bark: { ...DEFAULT_DEFINITION.materials.bark, type: 'smooth', groundTint: {} },
    leaf: { ...DEFAULT_DEFINITION.materials.leaf, crownNormals: 0.5, boughShading: 0.5, translucency: {} },
    occlusion: {},
    innerGlow: {},
  },
  fruit: { type: 'pear', sides: 6 },
  flowers: { type: 'cup', floweringGrowth: 0.5, palettes: [{ flowerColor: [{ t: 0, value: '#ffffff' }] }] },
  season: {
    ...DEFAULT_DEFINITION.season,
    flowers: [{ t: 0, value: 1 }],
    flowerColor: [{ t: 0, value: '#ffccdd' }],
    fruit: [{ t: 0, value: 1 }],
    fruitColor: [{ t: 0, value: '#ff0000' }],
    leafPalettes: [{ leafColor: [{ t: 0, value: '#33cc99' }], accent: '#ff66cc' }],
  },
});

const allFields = (): Field[] => [
  ...PARAMETER_GROUPS.flatMap((group) => group.fields),
  ...FLOWERS_FIELDS,
  ...FRUIT_FIELDS,
  ...ROOTS_FIELDS,
  ...GROUND_TINT_FIELDS,
  ...INNER_GLOW_FIELDS,
  ...MATERIAL_FEATURES.flatMap((feature) => feature.fields),
];

/** Polygon detail of the Roots: always the Style's choice, so no control (ADR 0007, #46). */
const STYLE_ONLY = ['tree.roots.sides', 'tree.roots.sections'];

const editable = [
  ...allFields().map((field) => field.path),
  ...branchLevelFields().map((field) => `tree.branches.*.${field.path}`),
  ...BRANCH_LEVEL_CURVES.map((curve) => `tree.branches.*.${curve.key}`),
  ...SEASON_TRACKS.map((track) => `season.${track.key}`),
  LEAF_PALETTES.path,
  FLOWER_PALETTES.path,
];

/** A Shrub with every optional Stems field present (Crown Shape curves, Twist). */
const FULL_SHRUB = parseDefinition({
  ...DEFAULT_SHRUB_DEFINITION,
  shrub: {
    ...DEFAULT_SHRUB_DEFINITION.shrub,
    stems: { ...DEFAULT_SHRUB_DEFINITION.shrub.stems, lengthProfile: [{ t: 0, value: 1 }], angleProfile: [{ t: 0, value: 1 }], twist: 0.3, twists: 3, twistStyle: 'corkscrew', spin: 'clockwise', twistCurve: 0.5 },
  },
});

describe('parameter panels', () => {
  it('offer a control for every Definition field, optional ones included (the Habit is fixed, Sculpts are edited in the preview, the Species label comes from the Start, Root detail from the Style)', () => {
    const paths = parameterPaths(FULL_DEFINITION).filter((path) => !['schemaVersion', 'habit', 'tree.sculpts', 'species', ...STYLE_ONLY].includes(path));
    expect(paths).toContain('materials.bark.normalMap');
    expect(paths).toContain('tree.branches.*.gravity');
    expect(paths).toContain('tree.branches.*.angleProfile');
    expect(paths).toContain('tree.trunk.stems');
    expect(paths).toContain('leaves.growthStart');
    expect(paths).toContain('tree.trunk.flare');
    expect(paths).toContain('tree.trunk.flareSections');
    expect(paths).toContain('fruit.hang');
    for (const key of ['color', 'height', 'strength']) expect(paths).toContain(`materials.bark.groundTint.${key}`);
    expect(paths).toContain('materials.leaf.crownNormals');
    for (const key of ['strength', 'edge', 'ambient']) expect(paths).toContain(`materials.leaf.translucency.${key}`);
    expect(paths).toContain('materials.occlusion.strength');
    for (const key of ['count', 'length', 'lengthVariation', 'radius', 'angle', 'bend']) expect(paths).toContain(`tree.roots.${key}`);
    expect(paths).toContain('season.fruitColor');
    expect(paths).toContain('season.flowerColor');
    expect(paths).toContain('flowers.palettes');
    expect(paths).toContain('flowers.floweringGrowth');
    expect(paths).toContain('season.leafPalettes');
    for (const key of ['leaf', 'veins']) expect(paths).toContain(`materials.innerGlow.${key}`);
    expect([...editable].sort()).toEqual([...paths].sort());
  });

  it('show the value an optional field means while it is absent', () => {
    const shown = Object.fromEntries(allFields().flatMap((field) => ('absent' in field ? [[field.path, field.absent]] : [])));
    expect(shown).toEqual({
      'tree.trunk.stems': 1,
      'tree.trunk.spread': 0,
      'tree.trunk.gravity': 0,
      'tree.trunk.twistStyle': 'snake',
      'tree.trunk.twist': 0,
      'tree.trunk.twists': 2,
      'tree.trunk.spin': 'random',
      'tree.trunk.twistCurve': 0,
      'tree.trunk.sweep': 0,
      'tree.trunk.sweeps': 1,
      'tree.trunk.flare': 0,
      'tree.trunk.flareSections': 3,
      'leaves.type': '',
      'leaves.growthStart': 0.1,
      'materials.bark.type': '',
      'fruit.sides': 8,
      'flowers.floweringGrowth': 0.6,
    });
    expect(SEASON_TRACKS.find((track) => track.key === 'flowers')?.absent).toEqual([{ t: 0, value: 1 }]);
    expect(SEASON_TRACKS.find((track) => track.key === 'flowerColor')?.absent).toEqual([{ t: 0, value: '#f7c6d9' }]);
    expect(SEASON_TRACKS.find((track) => track.key === 'fruit')?.absent).toEqual([{ t: 0, value: 1 }]);
    expect(SEASON_TRACKS.find((track) => track.key === 'fruitColor')?.absent).toEqual([{ t: 0, value: '#b8322a' }]);
    expect(BRANCH_LEVEL_CURVES.map((curve) => curve.absent)).toEqual([[{ t: 0, value: 1 }], [{ t: 0, value: 1 }]]);
  });

  it('have slider ranges the schema accepts, around the default values', () => {
    const numbers = [
      ...allFields(),
      ...branchLevelFields().map((field) => ({ ...field, path: `tree.branches.0.${field.path}` })),
    ].filter((field): field is Extract<Field, { kind: 'number' }> => field.kind === 'number');
    for (const field of numbers) {
      const [section, ...rest] = field.path.split('.');
      const set = (value: number) => {
        const patch = structuredClone(FULL_DEFINITION) as unknown as Record<string, unknown>;
        let node = patch[section!] as Record<string, unknown>;
        for (const key of rest.slice(0, -1)) node = node[key] as Record<string, unknown>;
        node[rest.at(-1)!] = value;
        return parseDefinition(patch);
      };
      // start <= end is checked across fields: test start only at its min, end only at its max.
      if (field.path !== 'tree.branches.0.start') expect(() => set(field.max), field.path).not.toThrow();
      if (field.path !== 'tree.branches.0.end') expect(() => set(field.min), field.path).not.toThrow();
    }
  });

  it('offer a Material features group: one toggle per feature, sliders over its 0..1 range', () => {
    expect(MATERIAL_FEATURES.map((feature) => [feature.key, feature.label, feature.path])).toEqual([
      ['crownNormals', 'Crown Normals', 'materials.leaf.crownNormals'],
      ['boughShading', 'Bough Shading', 'materials.leaf.boughShading'],
      ['translucency', 'Leaf Translucency', 'materials.leaf.translucency'],
      ['occlusion', 'Structural Occlusion', 'materials.occlusion'],
    ]);
    const sliders = MATERIAL_FEATURES.flatMap((feature) => feature.fields);
    expect(sliders.map((field) => field.path)).toEqual([
      'materials.leaf.crownNormals',
      'materials.leaf.boughShading',
      'materials.leaf.translucency.strength',
      'materials.leaf.translucency.edge',
      'materials.leaf.translucency.ambient',
      'materials.occlusion.strength',
    ]);
    for (const field of sliders) expect(field).toMatchObject({ kind: 'number', min: 0, max: 1, step: 0.01 });
    // Out of range is still rejected by the schema (a typed value beyond the slider).
    expect(() => parseDefinition({ ...FULL_DEFINITION, materials: { ...FULL_DEFINITION.materials, occlusion: { strength: 1.5 } } })).toThrow(
      /materials.occlusion.strength/,
    );
  });

  it('offer Inner Glow sliders for the leaves and the bark veins over 0..4 (1 = the Enchanted Style\'s own)', () => {
    expect(INNER_GLOW_FIELDS).toEqual([
      { kind: 'number', path: 'materials.innerGlow.leaf', label: 'Leaves', min: 0, max: 4, step: 0.05 },
      { kind: 'number', path: 'materials.innerGlow.veins', label: 'Bark veins', min: 0, max: 4, step: 0.05 },
    ]);
    const glow = (leaf: number) => () => parseDefinition({ ...DEFAULT_DEFINITION, materials: { ...DEFAULT_DEFINITION.materials, innerGlow: { leaf } } });
    expect(glow(4)).not.toThrow();
    expect(glow(4.1)).toThrow(/materials.innerGlow.leaf/);
  });

  it('offer a Leaf Start slider (0..1) in the leaves panel, showing the default Leaf Start while absent', () => {
    const leaves = PARAMETER_GROUPS.find((group) => group.id === 'leaves')!.fields;
    expect(leaves.find((field) => field.path === 'leaves.growthStart')).toEqual({
      kind: 'number', path: 'leaves.growthStart', label: 'Leaf Start', min: 0, max: 1, step: 0.01, absent: DEFAULT_LEAF_GROWTH_START, hint: 'Growth at which leaves begin',
    });
    const leafStart = (growthStart: number) => () => parseDefinition({ ...DEFAULT_DEFINITION, leaves: { ...DEFAULT_DEFINITION.leaves, growthStart } });
    expect(leafStart(0)).not.toThrow();
    expect(leafStart(1)).not.toThrow();
    expect(leafStart(1.1)).toThrow(/leaves.growthStart/);
  });

  it('offer exactly the choices the schema accepts', () => {
    const choices = allFields().filter((field) => field.kind === 'choice');
    expect(Object.fromEntries(choices.map((field) => [field.path, field.options]))).toEqual({
      'tree.trunk.twistStyle': ['snake', 'corkscrew'],
      'tree.trunk.spin': ['random', 'clockwise', 'counterclockwise'],
      'leaves.shape': ['card', 'clump', 'needle', 'puff'],
      'leaves.type': LEAF_TYPES,
      'materials.shading': ['standard', 'flat', 'toon', 'painted', 'whimsical', 'enchanted', 'stylized-painted'],
      'materials.bark.type': BARK_TYPES,
      'fruit.type': ['round', 'pear', 'nut', 'cone', 'berry', 'pod', 'seedhead'],
      'flowers.type': FLOWER_TYPES,
    });
    const fruitType = (type: string) => () => parseDefinition({ ...DEFAULT_DEFINITION, fruit: { type } });
    for (const type of ['round', 'pear', 'nut', 'cone', 'berry', 'pod', 'seedhead']) expect(fruitType(type)).not.toThrow();
    expect(fruitType('apple')).toThrow(/fruit.type/);
    const shading = (value: string) => () => parseDefinition({ ...DEFAULT_DEFINITION, materials: { ...DEFAULT_DEFINITION.materials, shading: value } });
    for (const value of ['standard', 'flat', 'toon', 'painted', 'whimsical', 'enchanted', 'stylized-painted']) expect(shading(value)).not.toThrow();
    expect(shading('glow')).toThrow(/materials.shading/);
    expect(() => parseDefinition({ ...DEFAULT_DEFINITION, tree: { ...DEFAULT_DEFINITION.tree, trunk: { ...DEFAULT_DEFINITION.tree.trunk, twistStyle: 'helix' } } })).toThrow(/tree.trunk.twistStyle/);
    expect(() => parseDefinition({ ...DEFAULT_DEFINITION, tree: { ...DEFAULT_DEFINITION.tree, trunk: { ...DEFAULT_DEFINITION.tree.trunk, spin: 'left' } } })).toThrow(/tree.trunk.spin/);
  });

  it('offer a Tip Branches slider (0-4, whole numbers) right after Count on each branch level, with its tooltip, showing 1 while absent on every level (ADR 0021)', () => {
    const paths = branchLevelFields().map((field) => field.path);
    expect(paths.slice(0, 2)).toEqual(['count', 'tipBranches']);
    expect(branchLevelFields().find((f) => f.path === 'tipBranches')).toEqual({
      kind: 'number',
      path: 'tipBranches',
      label: 'Tip Branches',
      min: 0,
      max: 4,
      step: 1,
      absent: 1,
      tooltip: 'Branches growing from the very tip of the parent: 0 = the parent ends in a stump, 1 = it carries on, 2+ = it forks.',
    });
  });

  it('offer the Twist group right after Gravity on each branch level: Twist style, Twist, Twists, Spin, Twist curve, Follow twist, showing Snake / no Twist / Random / 0 / off while absent', () => {
    const paths = branchLevelFields().map((field) => field.path);
    const at = paths.indexOf('gravity');
    expect(paths.slice(at, at + 7)).toEqual(['gravity', 'twistStyle', 'twist', 'twists', 'spin', 'twistCurve', 'followTwist']);
    const field = (path: string) => branchLevelFields().find((f) => f.path === path);
    expect(field('twistStyle')).toEqual({ kind: 'choice', path: 'twistStyle', label: 'Twist style', options: TWIST_STYLES, labels: { snake: 'Snake', corkscrew: 'Corkscrew' }, absent: 'snake' });
    expect(field('twist')).toEqual({ kind: 'number', path: 'twist', label: 'Twist', min: 0, max: 1, step: 0.01, absent: 0 });
    expect(field('twists')).toEqual({ kind: 'number', path: 'twists', label: 'Twists', min: 1, max: 8, step: 1, absent: 2 });
    expect(field('spin')).toEqual({ kind: 'choice', path: 'spin', label: 'Spin', options: SPINS, labels: { random: 'Random', clockwise: 'Clockwise', counterclockwise: 'Counter-clockwise' }, absent: 'random', hint: 'Corkscrew only' });
    expect(field('twistCurve')).toEqual({ kind: 'number', path: 'twistCurve', label: 'Twist curve', min: 0, max: 1, step: 0.01, absent: 0, hint: 'Corkscrew only' });
    expect(field('followTwist')).toEqual({ kind: 'toggle', path: 'followTwist', label: 'Follow twist', absent: false, hint: 'Corkscrew only' });
    expect(TWIST_STYLES).toEqual(['snake', 'corkscrew']);
    expect(SPINS).toEqual(['random', 'clockwise', 'counterclockwise']);
    for (const [path, value] of [['twistStyle', 'helix'], ['spin', 'left']]) {
      expect(() => parseDefinition({ ...DEFAULT_DEFINITION, tree: { ...DEFAULT_DEFINITION.tree, branches: [{ ...DEFAULT_DEFINITION.tree.branches[0]!, [path!]: value }] } })).toThrow(`tree.branches[0].${path}`);
    }
  });

  it('offer the Twist group on the trunk right after Trunk gravity: Twist style, Twist, Twists, Spin, Twist curve, showing Snake / no Twist / Random / 0 while absent; Follow twist only on branch levels', () => {
    const fields = PARAMETER_GROUPS.find((group) => group.id === 'trunk')!.fields;
    const paths = fields.map((field) => field.path);
    expect(allFields().filter((field) => field.path.endsWith('followTwist'))).toEqual([]);
    const at = paths.indexOf('tree.trunk.gravity');
    expect(paths.slice(at, at + 6)).toEqual(['tree.trunk.gravity', 'tree.trunk.twistStyle', 'tree.trunk.twist', 'tree.trunk.twists', 'tree.trunk.spin', 'tree.trunk.twistCurve']);
    const field = (path: string) => fields.find((f) => f.path === path);
    expect(field('tree.trunk.twistStyle')).toEqual({ kind: 'choice', path: 'tree.trunk.twistStyle', label: 'Twist style', options: TWIST_STYLES, labels: { snake: 'Snake', corkscrew: 'Corkscrew' }, absent: 'snake' });
    expect(field('tree.trunk.twist')).toEqual({ kind: 'number', path: 'tree.trunk.twist', label: 'Twist', min: 0, max: 1, step: 0.01, absent: 0 });
    expect(field('tree.trunk.twists')).toEqual({ kind: 'number', path: 'tree.trunk.twists', label: 'Twists', min: 1, max: 8, step: 1, absent: 2 });
    expect(field('tree.trunk.spin')).toEqual({ kind: 'choice', path: 'tree.trunk.spin', label: 'Spin', options: SPINS, labels: { random: 'Random', clockwise: 'Clockwise', counterclockwise: 'Counter-clockwise' }, absent: 'random', hint: 'Corkscrew only' });
    expect(field('tree.trunk.twistCurve')).toEqual({ kind: 'number', path: 'tree.trunk.twistCurve', label: 'Twist curve', min: 0, max: 1, step: 0.01, absent: 0, hint: 'Corkscrew only' });
    // The trunk has no Follow Twist.
    expect(paths.filter((path) => path.includes('follow'))).toEqual([]);
  });

  it('let a Crown Shape curve go beyond 1 (longer or wider branches) but not below 0', () => {
    for (const curve of BRANCH_LEVEL_CURVES) {
      expect(curve.min).toBe(0);
      expect(curve.max).toBeGreaterThan(1);
      const level = (value: number) => () =>
        parseDefinition({ ...DEFAULT_DEFINITION, tree: { ...DEFAULT_DEFINITION.tree, branches: [{ ...DEFAULT_DEFINITION.tree.branches[0]!, [curve.key]: [{ t: 0, value }] }] } });
      expect(level(curve.max)).not.toThrow();
      expect(level(-0.1)).toThrow();
    }
  });
});

describe('Shrub panels', () => {
  const shrubEditable = [
    'name',
    ...PARAMETER_GROUPS.filter((group) => !['tree', 'trunk'].includes(group.id)).flatMap((group) => group.fields.map((field) => field.path)),
    ...STEMS_FIELDS.map((field) => field.path),
    ...STEMS_CURVES.map((curve) => `shrub.stems.${curve.key}`),
    ...branchLevelFields().map((field) => `shrub.branches.*.${field.path}`),
    ...BRANCH_LEVEL_CURVES.map((curve) => `shrub.branches.*.${curve.key}`),
    'season.leafColor',
    'season.leafCoverage',
  ];

  it('offer a control for every field of the Stems and the branch levels on them (the Stems panel, ADR 0038)', () => {
    const paths = parameterPaths(FULL_SHRUB).filter((path) => !['schemaVersion', 'habit', 'shrub.sculpts'].includes(path));
    expect(paths).toContain('shrub.stems.fan');
    expect(paths).toContain('shrub.stems.lengthProfile');
    expect(paths.filter((path) => !shrubEditable.includes(path))).toEqual([]);
    const stemsPaths = (list: string[]) => list.filter((path) => path.startsWith('shrub.stems.')).sort();
    expect(stemsPaths(shrubEditable)).toEqual(stemsPaths(paths));
  });

  it('show the Stem count range as two whole-number sliders, and Stems fields with ranges the schema accepts', () => {
    expect(STEMS_FIELDS.slice(0, 2)).toEqual([
      { kind: 'number', path: 'shrub.stems.count.0', label: 'Fewest Stems', min: 1, max: 40, step: 1 },
      { kind: 'number', path: 'shrub.stems.count.1', label: 'Most Stems', min: 1, max: 40, step: 1 },
    ]);
    for (const field of STEMS_FIELDS) {
      if (field.kind !== 'number' || field.path.startsWith('shrub.stems.count')) continue;
      const key = field.path.split('.').at(-1)!;
      const set = (value: number) => () => parseDefinition({ ...FULL_SHRUB, shrub: { ...FULL_SHRUB.shrub, stems: { ...FULL_SHRUB.shrub.stems, [key]: value } } });
      expect(set(field.max), field.path).not.toThrow();
      expect(set(field.min), field.path).not.toThrow();
    }
  });

  it('a Stems Crown Shape curve is over the place in the clump and may go beyond 1', () => {
    expect(STEMS_CURVES.map((curve) => curve.key)).toEqual(['lengthProfile', 'angleProfile']);
    for (const curve of STEMS_CURVES) expect(curve.max).toBeGreaterThan(1);
  });
});

/** A Twiner with every optional field of the Habit Block present (Twining, Sections, Twist). */
const FULL_CLIMBER = parseDefinition({
  ...DEFAULT_CLIMBER_DEFINITION,
  climber: { ...DEFAULT_CLIMBER_DEFINITION.climber, climbs: 'twine', sections: 8, twist: 0.3, twists: 2, twistStyle: 'corkscrew', spin: 'clockwise', twistCurve: 0.5 },
});

describe('Climber panel (ADR 0038)', () => {
  const editable = [...CLIMBER_FIELDS, ...TWINING_FIELDS].map((field) => field.path);

  it('offers a control for every field of the climber Habit Block (Sculpts are made in the preview; Twist curve does nothing on a Strand)', () => {
    const paths = parameterPaths(FULL_CLIMBER).filter((path) => path.startsWith('climber.') && !['climber.sculpts', 'climber.twistCurve'].includes(path));
    expect(paths).toContain('climber.twining.maxSupport');
    expect(paths.filter((path) => !editable.includes(path))).toEqual([]);
    expect(editable.filter((path) => !paths.includes(path))).toEqual([]);
  });

  it('keeps the Twining fields apart (shown for Twiners only), and offers ranges the schema accepts', () => {
    expect(TWINING_FIELDS.every((field) => field.path.startsWith('climber.twining.'))).toBe(true);
    expect(CLIMBER_FIELDS.some((field) => field.path.startsWith('climber.twining.'))).toBe(false);
    for (const field of [...CLIMBER_FIELDS, ...TWINING_FIELDS]) {
      if (field.kind !== 'number' || field.path.startsWith('climber.reach')) continue;
      const set = (value: number) => () => parseDefinition(setPath(FULL_CLIMBER, field.path, value));
      expect(set(field.max), field.path).not.toThrow();
      expect(set(field.min), field.path).not.toThrow();
    }
  });
});

/** A copy of `definition` with the value at the dotted `path` replaced. */
function setPath(definition: object, path: string, value: unknown): unknown {
  const copy = structuredClone(definition) as Record<string, unknown>;
  const keys = path.split('.');
  const parent = keys.slice(0, -1).reduce((node, key) => node[key] as Record<string, unknown>, copy);
  parent[keys.at(-1)!] = value;
  return copy;
}
