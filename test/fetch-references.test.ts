import { describe, expect, it } from 'vitest';
import { imageType, linksIn } from '../scripts/fetch-references.mjs';

describe('the reference photos on an issue', () => {
  it('finds uploaded, linked and bare addresses once, with brackets that belong to them', () => {
    const text = '![oak](https://a.org/oak_(1).jpg) see https://b.org/oak.png. <img width="9" src="https://c.org/x?y=1&z=2" />\n[page](https://d.org/oak), https://b.org/oak.png';
    expect(linksIn(text)).toEqual(['https://a.org/oak_(1).jpg', 'https://b.org/oak.png', 'https://c.org/x?y=1&z=2', 'https://d.org/oak']);
    expect(linksIn('no photo yet')).toEqual([]);
  });

  it('knows an image by its bytes, not its name', () => {
    expect(imageType(Uint8Array.of(0xff, 0xd8, 0xff))).toBe('jpg');
    expect(imageType(new TextEncoder().encode('RIFF0000WEBP'))).toBe('webp');
    expect(imageType(new TextEncoder().encode('<!doctype html>'))).toBeUndefined();
  });
});
