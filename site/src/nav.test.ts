import { describe, expect, it } from 'vitest';
import { renderNav, sectionOf } from './nav';

describe('the site nav', () => {
  it('links "Plants" to the Catalogue at plants/, relative to the page', () => {
    expect(renderNav('index.html')).toContain('<li><a href="./plants/" data-site-link>Plants</a></li>');
    expect(renderNav('styles/index.html')).toContain('<li><a href="../plants/" data-site-link>Plants</a></li>');
    expect(renderNav('index.html')).not.toContain('>Trees<');
  });

  it('marks Plants as current on the Catalogue and every Species Page', () => {
    expect(sectionOf('plants/index.html')).toBe('plants');
    expect(sectionOf('/plants/oak/index.html')).toBe('plants');
    expect(renderNav('plants/oak/index.html')).toContain('<a href="../../plants/" data-site-link aria-current="page">Plants</a>');
  });
});
