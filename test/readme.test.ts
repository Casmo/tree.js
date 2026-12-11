// The README's code must match the real public API: every ```ts / ```tsx block is type-checked
// against the package entry points as if it were a module in a user's app (see markdown-snippets.ts).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { snippets, typeCheck } from './markdown-snippets';

const root = resolve(import.meta.dirname, '..');
const readme = readFileSync(resolve(root, 'README.md'), 'utf8');

/**
 * What the README's short snippets take from the ones before them (the Quick start's plant, Style and Species), with
 * their real types, so every call in them is still checked against the API.
 */
const PRELUDE = `
import type { ForestPlacement, Plant, PlantStyle } from '@casmo/tree.js';
declare global {
  const createPlant: typeof import('@casmo/tree.js').createPlant;
  const realistic: PlantStyle;
  const style: PlantStyle;
  const lowPoly: PlantStyle;
  const oak: typeof import('@casmo/tree.js/species').oak;
  const commonIvy: typeof import('@casmo/tree.js/species').commonIvy;
  const tree: Plant;
  const placements: ForestPlacement[];
}
export {};
`;

describe('README', () => {
  it('has TypeScript snippets', () => {
    expect(snippets(readme).length).toBeGreaterThan(5);
  });

  it('only shows code that type-checks against the published API', () => {
    expect(typeCheck(snippets(readme), 'README.md', PRELUDE)).toEqual([]);
  }, 60_000);

  it('covers every topic of the docs', () => {
    const headings = [...readme.matchAll(/^#{2,3} (.+)$/gm)].map((m) => m[1]!.toLowerCase());
    for (const topic of ['install', 'trees', 'shrubs', 'climbers', 'styles', 'growth', 'season', 'wind', 'forest', 'effects', 'react three fiber', 'cdn']) {
      expect(headings.some((h) => h.includes(topic)), `a heading about "${topic}"`).toBe(true);
    }
    // WebGPURenderer is required: the Quick start says so and links to the guide's section.
    expect(readme).toContain('](docs/guide.md#webgpurenderer-is-required)');
  });

  it('shows the tested CDN example for its import map', () => {
    const importMap = (html: string) => /<script type="importmap">([\s\S]*?)<\/script>/.exec(html)?.[1];
    const example = readFileSync(resolve(root, 'examples/cdn/index.html'), 'utf8');
    expect(readme).toContain('](examples/cdn/index.html)');
    // An import map shown in the README itself must be the tested one.
    const shown = importMap(readme);
    if (shown !== undefined) expect(JSON.parse(shown)).toEqual(JSON.parse(importMap(example)!));
  });
});
