import { describe, expect, it } from 'vitest';
import { editorForward } from './editor-forward';

describe('root forwarding to the Tree Editor', () => {
  it('forwards an old Tree Editor link, keeping its parameters', () => {
    expect(editorForward('?start=oak/realistic&seed=3')).toBe('editor/?start=oak/realistic&seed=3');
  });

  it.each(['start=birch/low-poly', 'seed=7', 'growth=0.5', 'season=0.25', 'backend=webgl'])('forwards on %s alone', (query) => {
    expect(editorForward(`?${query}`)).toBe(`editor/?${query}`);
  });

  it('keeps the hash', () => {
    expect(editorForward('?seed=2', '#x')).toBe('editor/?seed=2#x');
  });

  it('stays on the home page without Tree Editor parameters', () => {
    expect(editorForward('')).toBeNull();
    expect(editorForward('?style=painterly')).toBeNull();
  });
});
