// The 1.0 migration guide (docs/migrating-to-1.0.md, ADR 0035) must stay true to the public API: every name
// 0.x exported and 1.0 removed is in its renames tables, each old name there is really gone from its entry
// point and each new name really exported, and its 1.0 code type-checks. The README and CHANGELOG link it.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { snippets, typeCheck } from './markdown-snippets';

const root = resolve(import.meta.dirname, '..');
const GUIDE = 'docs/migrating-to-1.0.md';
const read = (file: string) => readFileSync(resolve(root, file), 'utf8');
const guide = read(GUIDE);

/** Package entry point -> its source module. */
const ENTRIES: Record<string, string> = {
  '@casmo/tree.js': 'src/index.ts',
  '@casmo/tree.js/react': 'src/react/index.ts',
  '@casmo/tree.js/effects': 'src/effects/index.ts',
};

/**
 * Every name the 0.10.0 public index exported that 1.0 removes (worked out once from the v0.10.0 tag, so it
 * is a list to check the guide against, not a copy of it). `/scene`, `/weather`, `/species` and the Style
 * entries removed none.
 */
const REMOVED: Record<string, string[]> = {
  '@casmo/tree.js': [
    'CreateTreeOptions', 'DeleteSculpt', 'ExportBakedTreeOptions', 'ForestTree', 'ForestTreeTraits', 'Tree', 'TreeAttributes',
    'TreeData', 'TreeDefinitionError', 'TreeOptions', 'TreeShaderHook', 'TreeShaderHooks', 'TreeShaderInput', 'TreeShaderOutput',
    'TreeStyle', 'bakeTree', 'disposeBakedTree', 'exportBakedTree', 'hashTreeData',
  ],
  '@casmo/tree.js/react': [
    'CustomTreeEffect', 'ForestTreePlacement', 'TreeEffect', 'TreeEffectProps', 'TreeProps', 'TreeShaderHook', 'TreeShaderHooks',
    'TreeShaderInput', 'TreeShaderOutput', 'preloadTreeStyle', 'useTreeStyle',
  ],
  '@casmo/tree.js/effects': [
    'CustomTreeEffect', 'CustomTreeEffectOptions', 'LiveTreeEffect', 'SUGGESTED_TREE_EFFECTS', 'TREE_ID', 'TREE_MASK', 'TREE_NORMAL',
    'TreeColorGradeOptions', 'TreeEffectInput', 'TreeEffectName', 'TreeEffectPlace', 'TreeEffects', 'TreeEffectsChannels',
    'TreeEffectsChoice', 'TreeEffectsOptions', 'TreeEffectsPass', 'TreeEffectsSettings', 'TreeHighlightOptions', 'TreeOutlineOptions',
    'TreePart', 'applyTreeEffects', 'createTreeEffects', 'createTreeMask', 'readTreeId', 'treeColorGrade', 'treeEffectsPass',
    'treeFromId', 'treeHighlight', 'treeIdMRT', 'treeIdOf', 'treeIdTexture', 'treeMaskMRT', 'treeNormalMRT', 'treeOutline', 'treePartOf',
  ],
};

/** The export renames table of each entry point: rows `| \`old\` | \`new\` | ... |` under `### \`<entry>\``. */
function renames(markdown: string): Record<string, [old: string, renamed: string][]> {
  const tables: Record<string, [string, string][]> = {};
  let entry: string | undefined;
  for (const line of markdown.split('\n')) {
    const heading = /^#{2,4} .*?`(@casmo\/tree\.js[^`]*)`/.exec(line);
    if (heading) entry = heading[1];
    else if (/^#{2,4} /.test(line)) entry = undefined;
    const row = /^\| `([A-Za-z_]+)` \| `([A-Za-z_]+)` \|/.exec(line);
    if (entry && row) (tables[entry] ??= []).push([row[1]!, row[2]!]);
  }
  return tables;
}

let exportCache: Record<string, Set<string>> | undefined;
/** The names each entry point exports (values and types), read with the TypeScript checker. */
function exportsOf(entry: string): Set<string> {
  if (!exportCache) {
    const configFile = ts.readConfigFile(resolve(root, 'tsconfig.json'), ts.sys.readFile);
    const { options } = ts.parseJsonConfigFileContent(configFile.config, ts.sys, root);
    const files = Object.values(ENTRIES).map((file) => resolve(root, file));
    const program = ts.createProgram(files, { ...options, noEmit: true });
    const checker = program.getTypeChecker();
    exportCache = Object.fromEntries(
      Object.entries(ENTRIES).map(([name, file]) => {
        const module = checker.getSymbolAtLocation(program.getSourceFile(resolve(root, file))!)!;
        return [name, new Set(checker.getExportsOfModule(module).map((s) => s.name))];
      }),
    );
  }
  return exportCache[entry]!;
}

describe('the migration guide to 1.0', () => {
  it('has the five sections', () => {
    const headings = [...guide.matchAll(/^## (.+)$/gm)].map((m) => m[1]!.toLowerCase());
    for (const section of ['renames', 'saved files', 'look changes', 'hard-coded strings', 'site & editor']) {
      expect(headings.some((h) => h.includes(section)), `a "## ${section}" section`).toBe(true);
    }
  });

  it('is linked from the README and the CHANGELOG', () => {
    expect(read('README.md')).toContain(`(${GUIDE})`);
    expect(read('CHANGELOG.md')).toContain(`(${GUIDE})`);
  });

  it('lists every export 1.0 removed in its entry point renames table', () => {
    const tables = renames(guide);
    for (const [entry, names] of Object.entries(REMOVED)) {
      const listed = new Set((tables[entry] ?? []).map(([old]) => old));
      expect(names.filter((name) => !listed.has(name)), `missing from the ${entry} table`).toEqual([]);
    }
  });

  it('names an old name that is gone and a new name that is exported, on every row', () => {
    const tables = renames(guide);
    expect(Object.keys(tables).sort()).toEqual(Object.keys(ENTRIES).sort());
    for (const [entry, rows] of Object.entries(tables)) {
      const exported = exportsOf(entry);
      expect(rows.filter(([old]) => exported.has(old)), `still exported from ${entry}`).toEqual([]);
      expect(rows.filter(([, renamed]) => !exported.has(renamed)), `not exported from ${entry}`).toEqual([]);
    }
  }, 60_000);

  it('only shows 1.0 code that type-checks against the published API', () => {
    expect(typeCheck(snippets(guide), GUIDE)).toEqual([]);
  }, 60_000);
});

describe('the README and docs examples', () => {
  it('create Plants with createPlant and <Plant>, not the createTree / <Tree> shortcuts', () => {
    for (const file of ['README.md', 'docs/species/README.md']) {
      const code = snippets(read(file)).map((s) => s.code).join('\n');
      expect(code.match(/\bcreateTree\b|<Tree\b/g) ?? [], file).toEqual([]);
    }
  });
});
