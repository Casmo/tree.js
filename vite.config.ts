import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

// Library build: ESM only, peer dependencies (three, react, @react-three/fiber) stay external.
// Type declarations are emitted separately by `tsc -p tsconfig.build.json`.
// The dev server (`npm run dev`) serves the examples from the repo root.
// The Tree Editor (editor/) imports the library by its package name, like any app would;
// in this repo those names resolve to the sources (see also `paths` in tsconfig.json).
export const packageAliases = [
  // Subpaths: '/styles/<name>', '/react', '/effects', '/scene', '/weather' -> src/<subpath>/index.ts
  { find: /^@casmo\/tree\.js\/([\w/-]+)$/, replacement: resolve(import.meta.dirname, 'src/$1/index.ts') },
  { find: /^@casmo\/tree\.js$/, replacement: resolve(import.meta.dirname, 'src/index.ts') },
];

// Textures (assets/textures/, made by scripts/generate-textures.mjs) are copied to dist/textures/
// as separate files (publicDir); src/textures finds them relative to its own module URL.
/** The `define` src/textures needs (also used by the editor, which sets its own texture base path). */
export function textureDefine(command: 'build' | 'serve'): Record<string, string> {
  return { __TREE_TEXTURES_DIR__: JSON.stringify(command === 'build' ? './textures/' : '../../assets/textures/') };
}

// Species (src/species/data/<habit>/<id>.json, ADR 0035): each its own chunk dist/species/<habit>/<id>.js, so
// importing one Species (or loading it with loadSpecies) never pulls in the others, and shipped verbatim as
// dist/species/<habit>/<id>.json (the public Species URL) for apps without a bundler. A new Species file is
// picked up automatically.
const SPECIES_DIR = resolve(import.meta.dirname, 'src/species/data');
/** Every Species file, relative to src/species/data: `<habit>/<id>.json`. */
export const speciesFiles = readdirSync(SPECIES_DIR, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .flatMap((habit) => readdirSync(resolve(SPECIES_DIR, habit.name)).filter((file) => file.endsWith('.json')).map((file) => `${habit.name}/${file}`));

/** Emits every Species JSON file as is into species/<habit>/<id>.json of the build (the library's, or the Tree Site's). */
export function speciesJson(): Plugin {
  return {
    name: 'tree-js-species-json',
    apply: 'build',
    generateBundle() {
      for (const file of speciesFiles) {
        this.emitFile({ type: 'asset', fileName: `species/${file}`, source: readFileSync(resolve(SPECIES_DIR, file), 'utf8') });
      }
    },
  };
}

export default defineConfig(({ command }) => ({
  resolve: { alias: packageAliases },
  // Relative, so the Re-route Worker (ADR 0030) is found next to the module that starts it,
  // `new Worker(new URL('./assets/reroute.worker-<hash>.js', import.meta.url))`, wherever the package is served from.
  base: './',
  // The Re-route Worker is bundled whole (its own copy of the Generator, three's core and three-mesh-bvh), so it loads
  // without the app's bundler or import map; bundlers that see the `new Worker(new URL(...))` bundle it again.
  worker: { format: 'es' },
  publicDir: 'assets',
  plugins: [speciesJson()],
  define: textureDefine(command),
  build: {
    target: 'es2022',
    sourcemap: true,
    minify: false,
    lib: {
      entry: {
        index: resolve(import.meta.dirname, 'src/index.ts'),
        // Styles: one lazily importable chunk each (`await import('@casmo/tree.js/styles/<name>')`).
        'styles/low-poly': resolve(import.meta.dirname, 'src/styles/low-poly/index.ts'),
        'styles/stylized': resolve(import.meta.dirname, 'src/styles/stylized/index.ts'),
        'styles/realistic': resolve(import.meta.dirname, 'src/styles/realistic/index.ts'),
        'styles/painterly': resolve(import.meta.dirname, 'src/styles/painterly/index.ts'),
        'styles/whimsical': resolve(import.meta.dirname, 'src/styles/whimsical/index.ts'),
        'styles/enchanted': resolve(import.meta.dirname, 'src/styles/enchanted/index.ts'),
        'styles/stylized-painterly': resolve(import.meta.dirname, 'src/styles/stylized-painterly/index.ts'),
        // React Three Fiber bindings; react and @react-three/fiber are optional peers, kept external.
        react: resolve(import.meta.dirname, 'src/react/index.ts'),
        // Tree Effects: opt-in post-processing nodes (three/addons stay external).
        effects: resolve(import.meta.dirname, 'src/effects/index.ts'),
        // Scene Pipeline: opt-in Scene Effects (depends on effects, never the other way round).
        scene: resolve(import.meta.dirname, 'src/scene/index.ts'),
        // Weather: opt-in ready-made Tree Shader Hooks (Snow Cover, Wetness), loaded only by games that import it.
        weather: resolve(import.meta.dirname, 'src/weather/index.ts'),
        // Species collection: one named export per Species, loadSpecies, SPECIES_NAMES, speciesNames.
        species: resolve(import.meta.dirname, 'src/species/index.ts'),
        ...Object.fromEntries(speciesFiles.map((file) => [`species/${file.slice(0, -'.json'.length)}`, resolve(SPECIES_DIR, file)])),
      },
      formats: ['es'],
    },
    rollupOptions: {
      // three-mesh-bvh (a dependency, loaded by the Climber path only) stays external too: the app's bundler resolves it.
      external: (id) => /^(three|three-mesh-bvh|react|react-dom|@react-three\/fiber)(\/|$)/.test(id),
    },
  },
  test: {
    include: ['src/**/*.test.{ts,tsx}', 'test/**/*.test.{ts,tsx}', 'editor/**/*.test.ts', 'site/**/*.test.ts'],
    environment: 'node',
    // Catalogue-wide tests generate every Species for several Seeds: well past vitest's 5 s default
    // on slow (CI) machines.
    testTimeout: 60_000,
  },
}));
