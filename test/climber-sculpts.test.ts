import { describe, expect, it } from 'vitest';
import { DefinitionError, parseDefinition, type ClimberDefinition, type ClimberSculpt } from '../src/definition';

const ivy = (sculpts: unknown[] = []) => ({ schemaVersion: 4, habit: 'climber', climber: { sculpts } }) as const;

describe('Climber Sculpts in the Definition (ADR 0031)', () => {
  it('save and load in the climber Habit Block', () => {
    const sculpts: ClimberSculpt[] = [
      { seed: 3, strand: '0', distance: 1.2, action: 'cut' },
      { seed: 3, strand: '1.14', distance: 0.3, action: 'leaves', coverage: 0.4 },
      { seed: 3, strand: '2', distance: 2.5, action: 'move', rotation: [0.1, 0, -0.4], scale: 0.8 },
    ];
    const def = parseDefinition(ivy(sculpts)) as ClimberDefinition;
    expect(def.climber.sculpts).toEqual(sculpts);
    const reloaded = parseDefinition(JSON.parse(JSON.stringify(def))) as ClimberDefinition;
    expect(reloaded.climber.sculpts).toEqual(sculpts);
  });

  it.each([
    ['a branch path instead of a Strand', { seed: 1, path: '0', action: 'cut' }, 'climber.sculpts[0].path'],
    ['a Strand id deeper than a Side Strand', { seed: 1, strand: '0.1.2', distance: 0, action: 'cut' }, 'climber.sculpts[0].strand'],
    ['a negative distance', { seed: 1, strand: '0', distance: -1, action: 'cut' }, 'climber.sculpts[0].distance'],
    ['coverage above 1', { seed: 1, strand: '0', distance: 0, action: 'leaves', coverage: 2 }, 'climber.sculpts[0].coverage'],
    ['a zero Move scale', { seed: 1, strand: '0', distance: 0, action: 'move', rotation: [0, 0, 0], scale: 0 }, 'climber.sculpts[0].scale'],
    ['the old action delete', { seed: 1, strand: '0', distance: 0, action: 'delete' }, 'climber.sculpts[0].action'],
  ])('refuses %s', (_, sculpt, path) => {
    let error: unknown;
    try {
      parseDefinition(ivy([sculpt]));
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(DefinitionError);
    expect((error as DefinitionError).field).toBe(path);
  });
});
