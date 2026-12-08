import { describe, expect, it } from 'vitest';
import { DEFAULT_TWINING, parseDefinition, type ClimberDefinitionInput } from '../src/index';

const twiner: ClimberDefinitionInput = { schemaVersion: 4, habit: 'climber', climber: { climbs: 'twine' } };

describe('a Twiner Definition', () => {
  it('takes Twining Type, Twining Hand, Pitch and Max Support, defaulted for a Twiner', () => {
    const definition = parseDefinition(twiner);
    expect(definition.climber.climbs).toBe('twine');
    expect(definition.climber.twining).toEqual(DEFAULT_TWINING);
    const given = parseDefinition({ ...twiner, climber: { climbs: 'twine', twining: { type: 'leafStalk', hand: 'clockwise', pitch: 0.5, maxSupport: 0.03 } } });
    expect(given.climber.twining).toEqual({ type: 'leafStalk', hand: 'clockwise', pitch: 0.5, maxSupport: 0.03 });
    expect(parseDefinition({ ...twiner, climber: { climbs: 'twine', twining: { pitch: 0.2 } } }).climber.twining).toEqual({ ...DEFAULT_TWINING, pitch: 0.2 });
  });

  it('has Twining fields for Twiners only', () => {
    expect(parseDefinition({ schemaVersion: 4, habit: 'climber', climber: {} }).climber.twining).toBeUndefined();
    expect(() => parseDefinition({ schemaVersion: 4, habit: 'climber', climber: { climbs: 'cling', twining: { pitch: 0.3 } } })).toThrow(
      /climber\.twining is for Twiners only/,
    );
    expect(() => parseDefinition({ ...twiner, climber: { climbs: 'twine', twining: { type: 'tendril' } } })).toThrow(/climber\.twining\.type must be one of "stem", "leafStalk"/);
    expect(() => parseDefinition({ ...twiner, climber: { climbs: 'twine', twining: { hand: 'left' } } })).toThrow(/climber\.twining\.hand/);
    expect(() => parseDefinition({ ...twiner, climber: { climbs: 'twine', twining: { pitch: 0 } } })).toThrow(/climber\.twining\.pitch must be a number > 0/);
    expect(() => parseDefinition({ ...twiner, climber: { climbs: 'twine', twining: { maxSupport: -1 } } })).toThrow(/climber\.twining\.maxSupport/);
  });
});
