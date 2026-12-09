import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const SRC = resolve(import.meta.dirname, '../src');

/** Every module and package a source module reaches through static imports and re-exports. */
function reach(entry: string): Set<string> {
  const seen = new Set<string>();
  const visit = (file: string) => {
    if (seen.has(file)) return;
    seen.add(file);
    if (!file.startsWith(SRC)) return;
    const source = readFileSync(file, 'utf8');
    for (const [, specifier] of source.matchAll(/(?:^|\n)\s*(?:import|export)\s(?!type\b)[^'";]*?from\s+'([^']+)'/g)) {
      if (!specifier!.startsWith('.')) {
        seen.add(specifier!);
        continue;
      }
      const base = resolve(dirname(file), specifier!);
      const target = [`${base}.ts`, `${base}.tsx`, resolve(base, 'index.ts')].find(existsSync);
      if (target) visit(target);
    }
  };
  visit(resolve(SRC, entry));
  return seen;
}

describe('three-mesh-bvh', () => {
  it('is loaded by the Climber path only, never by Tree-only code', () => {
    for (const entry of ['generator/index.ts', 'forest/index.ts', 'bake/index.ts', 'species/index.ts', 'styles/registry.ts', 'styles/realistic/index.ts', 'growth/index.ts', 'effects/index.ts']) {
      expect(reach(entry).has('three-mesh-bvh'), entry).toBe(false);
    }
    // createPlant reaches it through the Host module (a Climber routes synchronously at createPlant).
    expect(reach('plant/index.ts').has('three-mesh-bvh')).toBe(true);
    expect(reach('generator/index.ts').has(resolve(SRC, 'host/surface.ts'))).toBe(false);
  });
});
