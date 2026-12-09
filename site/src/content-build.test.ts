import { describe, expect, it } from 'vitest';
import { FIRST_TREE_SNIPPET, prerenderContent } from './content-build';

describe('prerendered content pages', () => {
  it('fills the Styles page with a section per Style', () => {
    const html = prerenderContent('styles/index.html', '<main><!-- style-sections --></main>');
    expect(html).not.toContain('<!-- style-sections -->');
    expect(html.match(/<section class="style-section"/g)).toHaveLength(7);
  });

  it('shows the first-tree example (the typechecked first-tree.example.ts) on Getting started, escaped', () => {
    expect(FIRST_TREE_SNIPPET).toContain("import { createPlant } from '@casmo/tree.js';");
    expect(FIRST_TREE_SNIPPET).toContain('createPlant(realistic.apply(oak), { seed: 42 })');
    expect(FIRST_TREE_SNIPPET.startsWith('import')).toBe(true);
    const html = prerenderContent('/getting-started/index.html', '<pre><code><!-- first-tree --></code></pre>');
    expect(html).toContain('import * as THREE from &#39;three/webgpu&#39;;');
    expect(html).not.toContain('<!-- first-tree -->');
  });

  it('fills the home page’s Style strip and featured Species', () => {
    const html = prerenderContent('/index.html', '<div><!-- showcase-strip --></div><ul><!-- featured-species --></ul>');
    expect(html.match(/<button[^>]*class="strip-style"/g)).toHaveLength(7);
    expect(html).toContain('href="plants/oak/"');
  });

  it('leaves other pages alone', () => {
    expect(prerenderContent('plants/index.html', '<!-- style-sections --><!-- first-tree -->')).toBe('<!-- style-sections --><!-- first-tree -->');
  });
});
