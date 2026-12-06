import { describe, expect, it } from 'vitest';
import { DEFAULT_STYLE, linkWithStyle, rememberedStyle, rememberStyle, STYLE_STORAGE_KEY } from './remembered-style';

/** In-memory stand-in for localStorage. */
function memoryStorage(initial: Record<string, string> = {}): Pick<Storage, 'getItem' | 'setItem'> & { items: Map<string, string> } {
  const items = new Map(Object.entries(initial));
  return { items, getItem: (key) => items.get(key) ?? null, setItem: (key, value) => void items.set(key, String(value)) };
}

describe('remembered Style', () => {
  it('is Realistic for a first-time visitor', () => {
    expect(DEFAULT_STYLE).toBe('realistic');
    expect(rememberedStyle('', memoryStorage())).toBe('realistic');
  });

  it('lets an explicit ?style= win and remembers it', () => {
    const storage = memoryStorage({ [STYLE_STORAGE_KEY]: 'painterly' });
    expect(rememberedStyle('?style=low-poly', storage)).toBe('low-poly');
    expect(storage.items.get(STYLE_STORAGE_KEY)).toBe('low-poly');
    expect(rememberedStyle('', storage)).toBe('low-poly');
  });

  it('remembers a Style the visitor picks on the page, ignoring storage that throws', () => {
    const storage = memoryStorage();
    rememberStyle('whimsical', storage);
    expect(rememberedStyle('', storage)).toBe('whimsical');
    const broken = { getItem: () => null, setItem: () => { throw new Error('quota'); } };
    expect(() => rememberStyle('whimsical', broken)).not.toThrow();
    expect(() => rememberStyle('whimsical', null)).not.toThrow();
  });

  it('keeps the remembered Style on a page without ?style=', () => {
    expect(rememberedStyle('?q=oak', memoryStorage({ [STYLE_STORAGE_KEY]: 'enchanted' }))).toBe('enchanted');
  });

  it('ignores an unknown ?style= and an unknown stored value', () => {
    const storage = memoryStorage({ [STYLE_STORAGE_KEY]: 'neon' });
    expect(rememberedStyle('?style=neon', storage)).toBe('realistic');
    expect(rememberedStyle('?style=bogus', memoryStorage({ [STYLE_STORAGE_KEY]: 'whimsical' }))).toBe('whimsical');
  });

  it('still works when browser storage is unavailable or throws', () => {
    const throwing = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('denied');
      },
    };
    expect(rememberedStyle('?style=stylized', throwing)).toBe('stylized');
    expect(rememberedStyle('', throwing)).toBe('realistic');
    expect(rememberedStyle('?style=stylized-painterly', null)).toBe('stylized-painterly');
  });
});

describe('links carry the Style', () => {
  it('adds ?style= to a relative link', () => {
    expect(linkWithStyle('../trees/', 'painterly')).toBe('../trees/?style=painterly');
    expect(linkWithStyle('./', 'low-poly')).toBe('./?style=low-poly');
  });

  it('keeps other query parameters and the hash, replacing an old Style', () => {
    expect(linkWithStyle('trees/?q=oak&style=stylized#list', 'enchanted')).toBe('trees/?q=oak&style=enchanted#list');
  });
});
