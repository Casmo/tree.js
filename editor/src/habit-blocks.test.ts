import { describe, expect, it } from 'vitest';
import { DEFAULT_TWINING, parseDefinition } from '@casmo/tree.js';
import { withClimbingWay } from './habit-blocks';
import { loadStart } from './starts';

describe('withClimbingWay (the Climber panel\'s "How it climbs")', () => {
  it('makes a Clinger a Twiner with the default Twining, and drops the Twining again for any other way', async () => {
    const ivy = await loadStart('common-ivy/low-poly');
    if (ivy.habit !== 'climber') throw new Error('not a Climber');
    const twiner = withClimbingWay(ivy, 'twine');
    expect(twiner.climber).toMatchObject({ climbs: 'twine', twining: DEFAULT_TWINING, reach: ivy.climber.reach });
    const scrambler = withClimbingWay(twiner, 'scramble');
    expect(scrambler.climber.climbs).toBe('scramble');
    expect(scrambler.climber.twining).toBeUndefined();
    expect(() => parseDefinition(scrambler)).not.toThrow();
    // A Twiner keeps its own Twining while it stays one.
    const wisteria = await loadStart('chinese-wisteria/low-poly');
    if (wisteria.habit !== 'climber') throw new Error('not a Climber');
    expect(withClimbingWay(wisteria, 'twine')).toBe(wisteria);
  });
});
