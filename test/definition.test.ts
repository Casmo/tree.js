import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { generatePlant } from '../src/generator';
import {
  coneCurve,
  CURRENT_SCHEMA_VERSION,
  loadStyle,
  STYLE_NAMES,
  hashPlantData,
  createTree,
  DEFAULT_BRANCH_LEVEL,
  DEFAULT_DEFINITION,
  DEFAULT_LEAF_GROWTH_START,
  extendDefinition,
  fetchDefinition,
  parseDefinition,
  DefinitionError,
  tipBranchesOf,
  type PlantDefinitionInput,
  type TreeDefinition,
} from '../src/index';
import { withoutTipBranches } from './definitions';

/** Parses a Definition that is a Tree (the fixtures and v1-v3 data are all Trees). */
const parseTree = (input: unknown) => parseDefinition(input) as TreeDefinition;
const fixture = (name: string): unknown =>
  JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8'));

function fieldOf(fn: () => unknown): string {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(DefinitionError);
    return (e as DefinitionError).field;
  }
  throw new Error('expected a DefinitionError');
}

describe('Definition migration', () => {
  it('migrates a schemaVersion 1 file (bark colour moves to materials, no branches or leaves)', () => {
    const def = parseTree(fixture('definition-v1.json'));
    expect(def.schemaVersion).toBe(4);
    expect(def.tree.trunk.length).toBe(5);
    expect(def.tree.trunk.sides).toBe(7);
    expect(def.materials.bark.color).toBe('#55402a');
    expect(def).not.toHaveProperty('bark');
    // A v1 tree was a bare trunk; migration keeps it that way.
    expect(def.tree.branches).toEqual([]);
    expect(def.leaves.count).toBe(0);
    expect(def.tree.sculpts).toEqual([]);
  });

  it('createTree accepts a v1 file', () => {
    expect(createTree(fixture('definition-v1.json') as PlantDefinitionInput, { seed: 3 }).definition.schemaVersion).toBe(4);
  });

  it('migrates a schemaVersion 2 broadleaf: `form` is dropped, nothing else changes', () => {
    const v2 = fixture('definition-v2-broadleaf.json') as Record<string, unknown>;
    const def = parseDefinition(v2);
    expect(def.schemaVersion).toBe(4);
    expect(def).not.toHaveProperty('form');
    expect(def.name).toBe('My oak');
    expect(def.tree.branches.every((b) => b.lengthProfile === undefined && b.angleProfile === undefined)).toBe(true);
  });

  it('migrates a schemaVersion 2 conifer: its cone becomes a length curve on the first branch level', () => {
    const def = parseTree(fixture('definition-v2-conifer.json'));
    expect(def).not.toHaveProperty('form');
    // start 0.27: full length at the lowest branches, shrinking to a tenth near the tip.
    expect(def.tree.branches[0]!.lengthProfile).toEqual([
      { t: 0.27, value: 1 },
      { t: expect.closeTo(0.927, 10) as number, value: 0.1 },
      { t: 1, value: 0.1 },
    ]);
    expect(def.tree.branches[0]!.angleProfile).toBeUndefined();
    expect(def.tree.branches[1]!.lengthProfile).toBeUndefined();
    expect(def.tree.sculpts).toEqual([{ seed: 7, path: '0.4', action: 'cut' }]);
  });

  it('coneCurve is the Crown Shape the migration writes, and the curve of every Style\'s own conifer', async () => {
    expect(coneCurve(0.18)).toEqual([{ t: 0.18, value: 1 }, { t: 0.918, value: 0.1 }, { t: 1, value: 0.1 }]);
    const conifer = parseTree(fixture('definition-v2-conifer.json'));
    expect(conifer.tree.branches[0]!.lengthProfile).toEqual(coneCurve(0.27));
    for (const name of STYLE_NAMES) {
      const level = (await loadStyle(name)).conifer.tree.branches[0]!;
      expect(level.lengthProfile, name).toEqual(coneCurve(level.start));
    }
  });

  it('a migrated v2 conifer without branches stays a valid, branchless tree', () => {
    const def = parseDefinition({ schemaVersion: 2, form: 'conifer', branches: [] });
    expect(def.tree.branches).toEqual([]);
  });

  it('a migrated v2 conifer with default branch levels gets the cone from the default start', () => {
    const def = parseDefinition({ schemaVersion: 2, form: 'conifer' });
    expect(def.tree.branches[0]!.lengthProfile![0]).toEqual({ t: DEFAULT_BRANCH_LEVEL.start, value: 1 });
  });

  // Golden hashes recorded with the v2 generator (special-cased `form: 'conifer'`) before the migration existed;
  // re-recorded once when the trunk's base ring sank below the ground (ADR 0007: only that ring changed), and once
  // when leaves rode on their twig from Leaf Start (ADR 0020: only the leaves' Growth attributes changed).
  // Tip Branches (ADR 0019) add branches to these trees; turned off, the trees are exactly as before.
  // The broadleaf's blossom migrates to Flowers (ADR 0026), re-recorded in the one Tree re-baseline (#210); without
  // its Flowers it hashed 528a77fb, f654c2bb and 33e534b7 as before (wood and leaves are unchanged).
  // Re-recorded in 2.0 when the triangles under a blossom's petals were turned the right way round (same vertices, same triangles).
  const before = {
    broadleaf: { 1: 'b6497994', 7: 'e6d2341b', 42: '7a99c9b5' },
    conifer: { 1: '2c27f8d2', 7: '9947b4f3', 42: 'f7031b28' },
  } as const;
  for (const [form, hashes] of Object.entries(before)) {
    it(`a migrated v2 ${form} grows exactly the same tree as before (geometry hash)`, () => {
      const def = parseTree(fixture(`definition-v2-${form}.json`));
      for (const [seed, hash] of Object.entries(hashes)) {
        expect(hashPlantData(generatePlant(withoutTipBranches(def), Number(seed)))).toBe(hash);
      }
    });
  }

  it.each(['definition-v1.json', 'definition-v2-broadleaf.json', 'definition-v2-conifer.json', 'definition-v3.json'])(
    '%s migrates step by step to the current Schema Version, a Tree with one Habit Block',
    (name) => {
      const def = parseTree(fixture(name));
      expect(def.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
      expect(def.habit).toBe('tree');
      expect(Object.keys(def.tree).sort()).toEqual(expect.arrayContaining(['branches', 'sculpts', 'trunk']));
      for (const key of ['trunk', 'branches', 'roots', 'sculpts']) expect(def).not.toHaveProperty(key);
    },
  );

  it('rejects a schemaVersion newer than this library supports', () => {
    expect(fieldOf(() => parseDefinition({ schemaVersion: 99 }))).toBe('schemaVersion');
  });
});

describe('Schema Version 4: Habit Blocks (ADR 0035)', () => {
  const v3 = () => fixture('definition-v3.json') as Record<string, unknown>;

  it('migrates a schemaVersion 3 file: Habit Tree, the shape moves into the tree block, the look stays top-level', () => {
    const def = parseDefinition(v3());
    expect(CURRENT_SCHEMA_VERSION).toBe(4);
    expect(def.schemaVersion).toBe(4);
    expect(def.habit).toBe('tree');
    for (const key of ['trunk', 'branches', 'roots', 'sculpts']) expect(def).not.toHaveProperty(key);
    expect(def.tree.trunk).toMatchObject({ length: 7, sides: 8, flare: 0.3 });
    expect(def.tree.branches.map((b) => b.count)).toEqual([9, 5]);
    expect(def.tree.roots).toMatchObject({ count: 5, angle: 20 });
    expect(def.name).toBe('My birch');
    expect(def.species).toBe('silver-birch');
    expect(def.leaves.count).toBe(10);
    expect(def.fruit?.count).toBe(0.5);
    expect(def.materials.bark.type).toBe('papery');
  });

  it('renames the Sculpt action delete to cut and keeps the other Sculpts as they were', () => {
    expect(parseDefinition(v3()).tree.sculpts).toEqual([
      { seed: 7, path: '0.4', action: 'cut' },
      { seed: 7, path: '0.2', action: 'move', rotation: [0, 0.5, 0], scale: 1.2 },
      { seed: 7, path: '0.3', action: 'leaves', coverage: 0.4 },
    ]);
  });

  // Recorded with the v3 generator before Schema Version 4 existed (seed 7 carries the Sculpts).
  const before = { 1: '38d55db2', 7: '93a24a34', 42: '627831c7' } as const;
  it('a migrated v3 tree grows exactly the same tree as before (geometry hash), its Cut included', () => {
    const def = parseDefinition(v3());
    for (const [seed, hash] of Object.entries(before)) expect(hashPlantData(generatePlant(def, Number(seed))), seed).toBe(hash);
  });

  it('drops a Painterly-sized v3 tree\'s styleScale and keeps its stored, already small lengths (ADR 0028)', () => {
    const def = parseDefinition({ ...v3(), styleScale: 0.21 });
    expect(def).not.toHaveProperty('styleScale');
    expect(def.tree.trunk.length).toBe(7);
    expect(def).toEqual(parseDefinition(v3()));
  });

  it('never mutates the v3 input it migrates', () => {
    const input = v3();
    const copy = structuredClone(input);
    parseDefinition(input);
    expect(input).toEqual(copy);
  });

  it('accepts a v4 Definition and round-trips it through JSON', () => {
    const def = parseDefinition({ schemaVersion: 4, habit: 'tree', tree: { trunk: { length: 6 }, sculpts: [{ seed: 2, path: '0.1', action: 'cut' }] } });
    expect(def.tree.trunk.length).toBe(6);
    expect(def.tree.branches).toEqual(DEFAULT_DEFINITION.tree.branches);
    expect(parseDefinition(JSON.parse(JSON.stringify(def)))).toEqual(def);
  });

  it('fills an empty tree block from the defaults', () => {
    expect(parseDefinition({ schemaVersion: 4, habit: 'tree', tree: {} })).toEqual(DEFAULT_DEFINITION);
  });

  const refused: [string, unknown, string, RegExp][] = [
    ['a missing Habit', { schemaVersion: 4, tree: {} }, 'habit', /habit is missing/],
    ['an unknown Habit', { schemaVersion: 4, habit: 'vine', vine: {} }, 'habit', /must be one of "tree", "climber", "shrub", got "vine"/],
    ['a Habit Block in a v3 Definition', { schemaVersion: 3, habit: 'tree', tree: {} }, 'habit', /is not a field of Schema Version 3/],
    ['a missing Habit Block', { schemaVersion: 4, habit: 'tree' }, 'tree', /tree is missing: a Plant of Habit "tree" needs its tree Habit Block/],
    ['a Habit Block that is not an object', { schemaVersion: 4, habit: 'tree', tree: [] }, 'tree', /must be an object/],
    ['an extra Habit Block', { schemaVersion: 4, habit: 'tree', tree: {}, climber: {} }, 'climber', /climber is a Habit Block, but this Plant's Habit is "tree"/],
    ['a mismatched Habit Block', { schemaVersion: 4, habit: 'tree', shrub: {} }, 'shrub', /shrub is a Habit Block, but this Plant's Habit is "tree"/],
    ['a shape field outside its Habit Block', { schemaVersion: 4, habit: 'tree', tree: {}, trunk: {} }, 'trunk', /trunk belongs in the tree Habit Block/],
    ['a bad field inside the Habit Block', { schemaVersion: 4, habit: 'tree', tree: { trunk: { radius: -1 } } }, 'tree.trunk.radius', /must be a number > 0/],
    ['an unknown field in the Habit Block', { schemaVersion: 4, habit: 'tree', tree: { leaves: {} } }, 'tree.leaves', /is not a known field/],
    ['styleScale in v4 (dropped with Painterly\'s compression)', { schemaVersion: 4, habit: 'tree', tree: {}, styleScale: 0.5 }, 'styleScale', /is not a known field/],
    ['the v3 Sculpt action delete in v4', { schemaVersion: 4, habit: 'tree', tree: { sculpts: [{ seed: 1, path: '0', action: 'delete' }] } }, 'tree.sculpts[0].action', /"cut"/],
  ];
  it.each(refused)('refuses %s with a DefinitionError', (_name, input, field, message) => {
    expect(fieldOf(() => parseDefinition(input))).toBe(field);
    expect(() => parseDefinition(input)).toThrow(message);
  });

  it('a Cut removes the branch and everything growing from it, on a Tree', () => {
    const def = parseDefinition({ schemaVersion: 4, habit: 'tree', tree: {} });
    const cut = parseDefinition({ ...def, tree: { ...def.tree, sculpts: [{ seed: 3, path: '0.1', action: 'cut' }] } });
    const paths = (d: typeof def) => generatePlant(d, 3).skeleton.branches.map((b) => b.path);
    expect(paths(def)).toContain('0.1');
    expect(paths(cut).filter((p) => p === '0.1' || p.startsWith('0.1.'))).toEqual([]);
    expect(paths(cut).length).toBeLessThan(paths(def).length);
  });
});

describe('Definition defaults', () => {
  it('fills a minimal Definition with the documented defaults', () => {
    expect(parseDefinition({ schemaVersion: 2 })).toEqual(DEFAULT_DEFINITION);
  });

  it('keeps given values and fills the rest of that section', () => {
    const def = parseDefinition({ schemaVersion: 2, trunk: { length: 7 }, wind: { leaves: 0.1 } });
    expect(def.tree.trunk.length).toBe(7);
    expect(def.tree.trunk.radius).toBe(0.25);
    expect(def.wind).toEqual({ trunk: 0.2, branches: 0.5, leaves: 0.1, frequency: 1 });
  });

  it('replaces the branches array and fills each partial level from DEFAULT_BRANCH_LEVEL', () => {
    const def = parseDefinition({ schemaVersion: 2, branches: [{ count: 3 }] });
    expect(def.tree.branches).toHaveLength(1);
    expect(def.tree.branches[0]).toEqual({ ...DEFAULT_BRANCH_LEVEL, count: 3 });
  });

  it('keeps a branch level\'s optional Twist fields: absent stays absent (no Twist), given values are kept', () => {
    const def = parseDefinition({ schemaVersion: 3, branches: [{}, { twist: 0.4, twists: 5 }] });
    expect('twist' in def.tree.branches[0]!).toBe(false);
    expect('twists' in def.tree.branches[0]!).toBe(false);
    expect([def.tree.branches[1]!.twist, def.tree.branches[1]!.twists]).toEqual([0.4, 5]);
  });

  it('keeps a branch level\'s optional Twist Style and Spin: absent stays absent (Snake, Random), given values are kept', () => {
    const def = parseDefinition({ schemaVersion: 3, branches: [{}, { twistStyle: 'corkscrew', spin: 'counterclockwise' }, { twistStyle: 'snake', spin: 'random' }] });
    expect('twistStyle' in def.tree.branches[0]!).toBe(false);
    expect('spin' in def.tree.branches[0]!).toBe(false);
    expect([def.tree.branches[1]!.twistStyle, def.tree.branches[1]!.spin]).toEqual(['corkscrew', 'counterclockwise']);
    expect([def.tree.branches[2]!.twistStyle, def.tree.branches[2]!.spin]).toEqual(['snake', 'random']);
    expect(parseDefinition({ schemaVersion: 3, branches: [{ spin: 'clockwise' }] }).tree.branches[0]!.spin).toBe('clockwise');
  });

  it('keeps a branch level\'s optional Twist Curve: absent stays absent (0), given values are kept', () => {
    const def = parseDefinition({ schemaVersion: 3, branches: [{}, { twistCurve: 0.6 }, { twistStyle: 'corkscrew', twistCurve: 1 }] });
    expect('twistCurve' in def.tree.branches[0]!).toBe(false);
    expect([def.tree.branches[1]!.twistCurve, def.tree.branches[2]!.twistCurve]).toEqual([0.6, 1]);
  });

  it('keeps the trunk\'s optional Twist Style, Spin and Twist Curve: absent stays absent (Snake, Random, 0), given values are kept', () => {
    const plain = parseDefinition({ schemaVersion: 3 });
    for (const key of ['twistStyle', 'spin', 'twistCurve']) expect(key in plain.tree.trunk, key).toBe(false);
    const def = parseDefinition({ schemaVersion: 3, trunk: { twistStyle: 'corkscrew', spin: 'counterclockwise', twistCurve: 0.6 } });
    expect([def.tree.trunk.twistStyle, def.tree.trunk.spin, def.tree.trunk.twistCurve]).toEqual(['corkscrew', 'counterclockwise', 0.6]);
  });

  it('keeps a branch level\'s optional Follow Twist: absent stays absent (off), given values are kept', () => {
    const def = parseDefinition({ schemaVersion: 3, branches: [{}, { followTwist: true }, { twistStyle: 'corkscrew', followTwist: false }] });
    expect('followTwist' in def.tree.branches[0]!).toBe(false);
    expect([def.tree.branches[1]!.followTwist, def.tree.branches[2]!.followTwist]).toEqual([true, false]);
  });

  it('keeps the optional Leaf Start (leaves.growthStart): absent stays absent and means 0.1, given values 0..1 are kept', () => {
    const plain = parseDefinition({ schemaVersion: 3 });
    expect('growthStart' in plain.leaves).toBe(false);
    expect(plain.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(DEFAULT_LEAF_GROWTH_START).toBe(0.1);
    for (const growthStart of [0, 0.35, 1]) {
      expect(parseDefinition({ schemaVersion: 3, leaves: { growthStart } }).leaves.growthStart).toBe(growthStart);
    }
  });

  it('keeps Leaf Start through a Definition JSON round-trip', () => {
    const def = parseDefinition({ schemaVersion: 3, leaves: { growthStart: 0.4 } });
    const back = parseDefinition(JSON.stringify(def));
    expect(back.leaves.growthStart).toBe(0.4);
    expect(back).toEqual(def);
  });

  it("keeps a branch level's optional Tip Branches: absent stays absent and means 1 on every branch level (ADR 0021)", () => {
    const def = parseDefinition({ schemaVersion: 3, branches: [{}, {}, {}, {}] });
    for (const level of def.tree.branches) expect('tipBranches' in level).toBe(false);
    expect(def.tree.branches.map((level) => tipBranchesOf(level))).toEqual([1, 1, 1, 1]);
    const given = parseDefinition({ schemaVersion: 3, branches: [{ tipBranches: 0 }, { tipBranches: 4 }, { tipBranches: 2 }, { tipBranches: 3 }] });
    expect(given.tree.branches.map((level) => level.tipBranches)).toEqual([0, 4, 2, 3]);
    expect(given.tree.branches.map((level) => tipBranchesOf(level))).toEqual([0, 4, 2, 3]);
    // Exports keep writing a value once it is set.
    expect(parseDefinition(JSON.parse(JSON.stringify(given)))).toEqual(given);
  });

  it('never returns objects shared with the defaults or the input', () => {
    const input = { schemaVersion: 2, trunk: { length: 3 } };
    const def = parseDefinition(input);
    def.tree.trunk.length = 99;
    def.season.leafColor[0]!.value = '#000000';
    expect(input.trunk.length).toBe(3);
    expect(DEFAULT_DEFINITION.season.leafColor[0]!.value).not.toBe('#000000');
    expect(parseDefinition({ schemaVersion: 2 }).tree.trunk.length).toBe(4);
  });

  it('keeps the trunk\'s optional Twist fields: absent stays absent (no Twist), given values are kept', () => {
    const plain = parseDefinition({ schemaVersion: 3 });
    expect('twist' in plain.tree.trunk).toBe(false);
    expect('twists' in plain.tree.trunk).toBe(false);
    const def = parseDefinition({ schemaVersion: 3, trunk: { twist: 0.6, twists: 4 } });
    expect([def.tree.trunk.twist, def.tree.trunk.twists]).toEqual([0.6, 4]);
  });

  it('fills a fully valid Definition back to itself (round-trips through JSON)', () => {
    const def = parseDefinition({ schemaVersion: 2, sculpts: [{ seed: 4, path: '0.2', action: 'delete' }] });
    expect(parseDefinition(JSON.parse(JSON.stringify(def)))).toEqual(def);
  });
});

describe('Definition validation names the bad field', () => {
  const cases: [string, unknown, string][] = [
    ['no schemaVersion', {}, 'schemaVersion'],
    ['non-integer schemaVersion', { schemaVersion: '2' }, 'schemaVersion'],
    ['negative trunk radius', { schemaVersion: 2, trunk: { radius: -1 } }, 'tree.trunk.radius'],
    ['too few trunk sides', { schemaVersion: 2, trunk: { sides: 2 } }, 'tree.trunk.sides'],
    ['unknown field (typo)', { schemaVersion: 2, trunk: { lenght: 3 } }, 'tree.trunk.lenght'],
    ['unknown section', { schemaVersion: 2, twigs: {} }, 'twigs'],
    ['section not an object', { schemaVersion: 2, leaves: 3 }, 'leaves'],
    ['unknown form (v2)', { schemaVersion: 2, form: 'palm' }, 'form'],
    ['form is no longer a v3 field', { schemaVersion: 3, form: 'conifer' }, 'form'],
    ['empty length curve', { schemaVersion: 3, branches: [{ lengthProfile: [] }] }, 'tree.branches[0].lengthProfile'],
    [
      'length curve keyframe value',
      { schemaVersion: 3, branches: [{}, { lengthProfile: [{ t: 0, value: -1 }] }] },
      'tree.branches[1].lengthProfile[0].value',
    ],
    [
      'unsorted angle curve',
      { schemaVersion: 3, branches: [{ angleProfile: [{ t: 0.8, value: 1 }, { t: 0.2, value: 2 }] }] },
      'tree.branches[0].angleProfile[1].t',
    ],
    ['angle curve keyframe t', { schemaVersion: 3, branches: [{ angleProfile: [{ t: 1.5, value: 1 }] }] }, 'tree.branches[0].angleProfile[0].t'],
    ['branch angle out of range', { schemaVersion: 2, branches: [{}, { angle: 200 }] }, 'tree.branches[1].angle'],
    ['branch twist above 1', { schemaVersion: 3, branches: [{ twist: 1.2 }] }, 'tree.branches[0].twist'],
    ['branch twist below 0', { schemaVersion: 3, branches: [{}, { twist: -0.1 }] }, 'tree.branches[1].twist'],
    ['branch twists not an integer', { schemaVersion: 3, branches: [{ twists: 2.5 }] }, 'tree.branches[0].twists'],
    ['branch twists below 1', { schemaVersion: 3, branches: [{ twists: 0 }] }, 'tree.branches[0].twists'],
    ['branch twists above 8', { schemaVersion: 3, branches: [{ twists: 9 }] }, 'tree.branches[0].twists'],
    ['unknown branch Twist Style', { schemaVersion: 3, branches: [{ twistStyle: 'helix' }] }, 'tree.branches[0].twistStyle'],
    ['unknown branch Spin', { schemaVersion: 3, branches: [{}, { spin: 'left' }] }, 'tree.branches[1].spin'],
    ['branch Twist Curve above 1', { schemaVersion: 3, branches: [{ twistCurve: 1.5 }] }, 'tree.branches[0].twistCurve'],
    ['branch Twist Curve below 0', { schemaVersion: 3, branches: [{}, { twistCurve: -0.1 }] }, 'tree.branches[1].twistCurve'],
    ['branch Follow Twist not a boolean', { schemaVersion: 3, branches: [{}, { followTwist: 'yes' }] }, 'tree.branches[1].followTwist'],
    ['branch Follow Twist as a number', { schemaVersion: 3, branches: [{ followTwist: 1 }] }, 'tree.branches[0].followTwist'],
    ['Tip Branches negative', { schemaVersion: 3, branches: [{ tipBranches: -1 }] }, 'tree.branches[0].tipBranches'],
    ['Tip Branches above 4', { schemaVersion: 3, branches: [{}, { tipBranches: 5 }] }, 'tree.branches[1].tipBranches'],
    ['Tip Branches not an integer', { schemaVersion: 3, branches: [{ tipBranches: 1.5 }] }, 'tree.branches[0].tipBranches'],
    ['Tip Branches on the trunk', { schemaVersion: 3, trunk: { tipBranches: 1 } }, 'tree.trunk.tipBranches'],
    ['Follow Twist on the trunk', { schemaVersion: 3, trunk: { followTwist: true } }, 'tree.trunk.followTwist'],
    ['trunk twist above 1', { schemaVersion: 3, trunk: { twist: 1.2 } }, 'tree.trunk.twist'],
    ['trunk twist below 0', { schemaVersion: 3, trunk: { twist: -0.1 } }, 'tree.trunk.twist'],
    ['trunk twists not an integer', { schemaVersion: 3, trunk: { twists: 2.5 } }, 'tree.trunk.twists'],
    ['trunk twists below 1', { schemaVersion: 3, trunk: { twists: 0 } }, 'tree.trunk.twists'],
    ['trunk twists above 8', { schemaVersion: 3, trunk: { twists: 9 } }, 'tree.trunk.twists'],
    ['unknown trunk Twist Style', { schemaVersion: 3, trunk: { twistStyle: 'helix' } }, 'tree.trunk.twistStyle'],
    ['unknown trunk Spin', { schemaVersion: 3, trunk: { spin: 'left' } }, 'tree.trunk.spin'],
    ['trunk Twist Curve above 1', { schemaVersion: 3, trunk: { twistCurve: 1.5 } }, 'tree.trunk.twistCurve'],
    ['trunk Twist Curve below 0', { schemaVersion: 3, trunk: { twistCurve: -0.1 } }, 'tree.trunk.twistCurve'],
    ['branch end before start', { schemaVersion: 2, branches: [{ start: 0.8, end: 0.2 }] }, 'tree.branches[0].end'],
    ['too many branch levels', { schemaVersion: 2, branches: [{}, {}, {}, {}, {}] }, 'tree.branches'],
    ['leaf shape', { schemaVersion: 2, leaves: { shape: 'square' } }, 'leaves.shape'],
    ['Leaf Start above 1', { schemaVersion: 3, leaves: { growthStart: 1.2 } }, 'leaves.growthStart'],
    ['Leaf Start below 0', { schemaVersion: 3, leaves: { growthStart: -0.1 } }, 'leaves.growthStart'],
    ['Leaf Start not a number', { schemaVersion: 3, leaves: { growthStart: '0.2' } }, 'leaves.growthStart'],
    ['Leaf Start not finite', { schemaVersion: 3, leaves: { growthStart: NaN } }, 'leaves.growthStart'],
    ['bark colour', { schemaVersion: 2, materials: { bark: { color: 'brown' } } }, 'materials.bark.color'],
    ['texture url', { schemaVersion: 2, materials: { leaf: { map: 3 } } }, 'materials.leaf.map'],
    ['shading', { schemaVersion: 2, materials: { shading: 'pbr' } }, 'materials.shading'],
    ['empty keyframe track', { schemaVersion: 2, season: { leafCoverage: [] } }, 'season.leafCoverage'],
    ['keyframe value', { schemaVersion: 2, season: { leafCoverage: [{ t: 0, value: 2 }] } }, 'season.leafCoverage[0].value'],
    ['keyframe missing t', { schemaVersion: 2, season: { leafColor: [{ value: '#ffffff' }] } }, 'season.leafColor[0].t'],
    [
      'unsorted keyframes',
      { schemaVersion: 2, season: { leafCoverage: [{ t: 0.5, value: 1 }, { t: 0.2, value: 0 }] } },
      'season.leafCoverage[1].t',
    ],
    ['wind frequency', { schemaVersion: 2, wind: { frequency: 0 } }, 'wind.frequency'],
    ['variation range', { schemaVersion: 2, variation: { season: 1.5 } }, 'variation.season'],
    ['sculpt action', { schemaVersion: 2, sculpts: [{ seed: 1, path: '0', action: 'paint' }] }, 'tree.sculpts[0].action'],
    ['sculpt path', { schemaVersion: 2, sculpts: [{ seed: 1, path: '0.x', action: 'delete' }] }, 'tree.sculpts[0].path'],
    ['sculpt missing seed', { schemaVersion: 2, sculpts: [{ path: '0', action: 'delete' }] }, 'tree.sculpts[0].seed'],
    [
      'move sculpt rotation',
      { schemaVersion: 2, sculpts: [{ seed: 1, path: '0.1', action: 'move', rotation: [0, 1], scale: 1 }] },
      'tree.sculpts[0].rotation',
    ],
    [
      'move sculpt scale',
      { schemaVersion: 2, sculpts: [{ seed: 1, path: '0.1', action: 'move', rotation: [0, 1, 0], scale: 0 }] },
      'tree.sculpts[0].scale',
    ],
    ['leaves sculpt coverage', { schemaVersion: 2, sculpts: [{ seed: 1, path: '0', action: 'leaves', coverage: 1.5 }] }, 'tree.sculpts[0].coverage'],
    ['sculpt seed', { schemaVersion: 2, sculpts: [{ seed: Infinity, path: '0', action: 'delete' }] }, 'tree.sculpts[0].seed'],
    ['sculpt field of another action', { schemaVersion: 2, sculpts: [{ seed: 1, path: '0', action: 'delete', scale: 2 }] }, 'tree.sculpts[0].scale'],
    ['bad field after migration', { schemaVersion: 1, bark: { color: 'red' } }, 'materials.bark.color'],
  ];
  it.each(cases)('%s', (_name, input, field) => {
    expect(fieldOf(() => parseDefinition(input))).toBe(field);
  });

  it('puts the field path and the received value in the message', () => {
    expect(() => parseDefinition({ schemaVersion: 2, trunk: { radius: -1 } })).toThrow(
      'Invalid Plant Definition: tree.trunk.radius must be a number > 0, got -1',
    );
  });

  it('rejects non-objects', () => {
    expect(() => parseDefinition(null)).toThrow(DefinitionError);
    expect(() => parseDefinition([])).toThrow(DefinitionError);
  });
});

describe('loading Definitions from JSON', () => {
  const json = JSON.stringify({ schemaVersion: 2, name: 'oak', trunk: { length: 6 } });

  it('createTree accepts a Definition from parsed JSON', () => {
    const tree = createTree(JSON.parse(json) as unknown as PlantDefinitionInput, { seed: 1 });
    expect(tree.definition.name).toBe('oak');
    expect((tree.definition as TreeDefinition).tree.trunk.length).toBe(6);
  });

  it('parseDefinition accepts a JSON string and reports bad JSON', () => {
    expect(parseTree(json).tree.trunk.length).toBe(6);
    expect(fieldOf(() => parseDefinition('{ nope'))).toBe('(root)');
  });

  it('fetchDefinition loads, migrates and validates a JSON file by URL', async () => {
    const v1 = readFileSync(new URL('./fixtures/definition-v1.json', import.meta.url), 'utf8');
    const def = await fetchDefinition(`data:application/json,${encodeURIComponent(v1)}`);
    expect(def.schemaVersion).toBe(4);
    expect(def.materials.bark.color).toBe('#55402a');
    await expect(fetchDefinition('data:application/json,{"schemaVersion":2,"form":"x"}')).rejects.toThrow(/form/);
  });
});

describe('extendDefinition', () => {
  it('changes a few parameters of a base Definition and keeps the rest', () => {
    const base = parseDefinition({ schemaVersion: 2, form: 'conifer', trunk: { length: 9 } });
    const def = extendDefinition(base, { tree: { trunk: { radius: 0.5 } }, materials: { bark: { color: '#112233' } } });
    expect(def.tree.branches[0]!.lengthProfile).toEqual(base.tree.branches[0]!.lengthProfile);
    expect(def.tree.trunk).toMatchObject({ length: 9, radius: 0.5 });
    expect(def.materials.bark).toMatchObject({ color: '#112233', roughness: 0.9 });
    expect(base.tree.trunk.radius).toBe(0.25);
  });

  it('validates the result', () => {
    expect(fieldOf(() => extendDefinition(DEFAULT_DEFINITION, { leaves: { count: -1 } }))).toBe('leaves.count');
  });
});
