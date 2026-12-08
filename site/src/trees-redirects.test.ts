import { SPECIES_NAMES } from '@casmo/tree.js/species';
import { describe, expect, it } from 'vitest';
import { redirectPage, TREES_REDIRECTS } from './trees-redirects';

describe('the old /trees/ URLs', () => {
  it('forward the Catalogue and every Species Page to their /plants/ page, relative to the old page', () => {
    expect(TREES_REDIRECTS).toHaveLength(SPECIES_NAMES.length + 1);
    expect(TREES_REDIRECTS[0]).toEqual({ file: 'trees/index.html', target: '../plants/' });
    expect(TREES_REDIRECTS).toContainEqual({ file: 'trees/oak/index.html', target: '../../plants/oak/' });
    expect(TREES_REDIRECTS).toContainEqual({ file: 'trees/douglas-fir/index.html', target: '../../plants/douglas-fir/' });
  });

  it('is a static page that replaces itself with the target, keeping the query and hash', () => {
    const html = redirectPage('../../plants/oak/');
    expect(html).toContain('<script>location.replace("../../plants/oak/" + location.search + location.hash);</script>');
    // Without scripts: a meta refresh (no query), and a link to follow by hand.
    expect(html).toContain('<noscript><meta http-equiv="refresh" content="0; url=../../plants/oak/" /></noscript>');
    expect(html).toContain('<a href="../../plants/oak/">');
    expect(html).toContain('<meta name="robots" content="noindex" />');
    expect(html.indexOf('<script>')).toBeLessThan(html.indexOf('<noscript>'));
  });
});
