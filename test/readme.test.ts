// The README's code must match the real public API: every ```ts / ```tsx block is type-checked
// against the package entry points as if it were a module in a user's app (see markdown-snippets.ts).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { snippets, typeCheck } from './markdown-snippets';

const root = resolve(import.meta.dirname, '..');
const readme = readFileSync(resolve(root, 'README.md'), 'utf8');

describe('README', () => {
  it('has TypeScript snippets', () => {
    expect(snippets(readme).length).toBeGreaterThan(5);
  });

  it('only shows code that type-checks against the published API', () => {
    expect(typeCheck(snippets(readme), 'README.md')).toEqual([]);
  }, 60_000);

  it('covers every topic of the docs', () => {
    const headings = [...readme.matchAll(/^#{2,3} (.+)$/gm)].map((m) => m[1]!.toLowerCase());
    for (const topic of ['install', 'webgpurenderer', 'styles', 'growth', 'season', 'wind', 'forest', 'tree effects', 'react three fiber', 'import map']) {
      expect(headings.some((h) => h.includes(topic)), `a heading about "${topic}"`).toBe(true);
    }
  });

  it('shows the same import map as the tested CDN example', () => {
    const importMap = (html: string) => JSON.parse(/<script type="importmap">([\s\S]*?)<\/script>/.exec(html)![1]!);
    const example = readFileSync(resolve(root, 'examples/cdn/index.html'), 'utf8');
    expect(importMap(readme)).toEqual(importMap(example));
  });
});
