/* global console, process */
// A Tree Species next to its reference photos, on one sheet, with its measurements: for rebuilding a tree
// from a photo (.claude/skills/rebuild-tree).
//
//   node scripts/compare-reference.mjs <species> <out.jpg> [photo ...] [--style=realistic] [--season=0.1] [--port=<a free one>]
//
// Rows: the photos; the Style at three Seeds in summer; the same in autumn, on the last day of full leaf, and in
// winter (deciduous Species), in full flower and with ripe Fruit (every Style, when they come and go), and at --season (0..1, for a photo of spring); one tree per Leaf Palette in autumn and summer; every Style at Seed 1. Prints height, crown width, trunk, crown base and
// outline per Seed, to hold against the photo: widths from edge to edge, as a photo shows them, averaged over 8 sides.
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer as createSocket } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, extname, join, resolve } from 'node:path';
import { createServer } from 'vite';
import { speciesPath } from './generate-species.mjs';
import { startSpeciesRenderer, STYLES, SUMMER } from './species-renderer.mjs';

const SEEDS = [1, 7, 42];
/** Sides the crown is measured from, and the height bands of its outline. */
const SIDES = 8;
const BANDS = 10;
const args = process.argv.slice(2);
const options = Object.fromEntries(args.filter((a) => a.startsWith('--')).map((a) => a.slice(2).split('=')));
const [id, out, ...photos] = args.filter((a) => !a.startsWith('--'));
if (!id || !out) throw new Error('Usage: node scripts/compare-reference.mjs <species> <out.jpg> [photo ...]');
const style = options.style ?? 'realistic';
const species = JSON.parse(readFileSync(speciesPath(id), 'utf8'));
const coverage = species.season.leafCoverage;
const deciduous = coverage.some((k) => k.value === 0);
/** The last day of full leaf (coloured, not yet falling), as the gallery's autumn shot; undefined for an evergreen. */
const autumn = deciduous ? coverage.filter((k) => k.value >= 1).at(-1).t : undefined;
/** The middle of the leafless time after it (to the year's end when the leaves come back in spring); undefined for an evergreen. */
const bare = coverage.filter((k) => k.value === 0 && k.t > autumn).map((k) => k.t);
const winter = bare.length > 0 ? (bare[0] + (bare.length > 1 ? bare.at(-1) : 1)) / 2 : undefined;

/** The day of most Flowers, and the one of ripe Fruit (its last colour, as in the gallery); undefined when they don't come and go. */
const flowering = species.flowers && species.season.flowers?.reduce((most, k) => (k.value > most.value ? k : most)).t;
const ripe = species.fruit && species.season.fruit?.some((k) => k.value === 0) ? species.season.fruitColor?.at(-1)?.t : undefined;

/** A port nothing listens on, so several sheets can be made at once. */
const freePort = () =>
  new Promise((done, fail) => {
    const socket = createSocket().once('error', fail);
    socket.listen(0, () => {
      const { port } = socket.address();
      socket.close(() => done(port));
    });
  });

/** Crown width and the half width of each height band (bottom to top), seen from the side and averaged over SIDES. */
function outline(p, height) {
  let width = 0;
  const halfWidths = Array(BANDS).fill(0);
  for (let side = 0; side < SIDES; side++) {
    const angle = (side * Math.PI) / SIDES;
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    const low = Array(BANDS).fill(Infinity);
    const high = Array(BANDS).fill(-Infinity);
    for (let i = 0; i < p.length; i += 3) {
      const x = p[i] * c + p[i + 2] * s;
      const band = Math.min(BANDS - 1, Math.max(0, Math.floor((p[i + 1] / height) * BANDS)));
      low[band] = Math.min(low[band], x);
      high[band] = Math.max(high[band], x);
    }
    width += (Math.max(...high) - Math.min(...low)) / SIDES;
    for (let band = 0; band < BANDS; band++) if (high[band] >= low[band]) halfWidths[band] += (high[band] - low[band]) / 2 / SIDES;
  }
  return { width, halfWidths };
}

/** Measures the generated tree at each Seed, in metres, and finds the first Seed of each Leaf Palette. */
async function measure() {
  const vite = await createServer({ server: { middlewareMode: true, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
  try {
    const { parseDefinition } = await vite.ssrLoadModule('/src/index.ts');
    const { generatePlant } = await vite.ssrLoadModule('/src/generator/index.ts');
    const { default: chosen } = await vite.ssrLoadModule(`/src/styles/${style}/index.ts`);
    const { pickLeafPalette } = await vite.ssrLoadModule('/src/season/index.ts');
    const palettes = species.season.leafPalettes ?? [];
    const paletteSeeds = palettes.map((palette) => {
      for (let seed = 1; seed < 1000; seed++) if (pickLeafPalette(species, seed) === palette) return seed;
      throw new Error('No Seed below 1000 picks one of the Leaf Palettes');
    });
    const table = SEEDS.map((seed) => {
      const { skeleton, wood, leaves, fruit, flowers } = generatePlant(parseDefinition(chosen.apply(species)), seed);
      const ys = [];
      const p = leaves.positions;
      for (let i = 1; i < p.length; i += 3) ys.push(p[i]);
      ys.sort((a, b) => a - b);
      const height = ys.at(-1);
      const { width, halfWidths } = outline(p, height);
      const trunk = 2 * skeleton.branches[0].points[0].radius;
      return {
        seed,
        height: height.toFixed(1),
        'crown width': width.toFixed(1),
        'width / height': (width / height).toFixed(2),
        'trunk width / height': (trunk / height).toFixed(3),
        'crown base / height': (ys[Math.floor(ys.length * 0.02)] / height).toFixed(2),
        'lowest leaf / height': (ys[0] / height).toFixed(2),
        triangles: (wood.indices.length + leaves.indices.length + fruit.indices.length) / 3,
        'in Flowers': flowers.indices.length / 3,
        halfWidths: halfWidths.map((half) => (half / height).toFixed(2)),
      };
    });
    return { table, paletteSeeds };
  } finally {
    await vite.close();
  }
}

const { table, paletteSeeds } = await measure();
console.table(table.map((row) => Object.fromEntries(Object.entries(row).filter(([key]) => key !== 'halfWidths'))));
console.log(`Outline: half width / height in ${BANDS} bands of the height, bottom to top (0.00: no leaves there)`);
for (const { seed, halfWidths } of table) console.log(`  Seed ${seed}: ${halfWidths.join(' ')}`);

const dir = mkdtempSync(join(tmpdir(), 'compare-reference-'));
const renderer = await startSpeciesRenderer({ port: Number(options.port ?? (await freePort())), size: 420 });
try {
  const row = async (items) => {
    const cells = [];
    for (const { label, ...shot } of items) {
      const path = join(dir, `${shot.style}-${shot.seed}-${shot.season}.jpg`);
      await renderer.render({ id, path, type: 'jpeg', quality: 88, ...shot });
      cells.push({ label, path });
    }
    return cells;
  };
  const rows = [
    photos.map((path, i) => ({ label: `photo ${i + 1}`, path })),
    await row(SEEDS.map((seed) => ({ label: `${style}, Seed ${seed}`, style, seed, season: SUMMER }))),
    autumn === undefined ? [] : await row(SEEDS.map((seed) => ({ label: `autumn, Seed ${seed}`, style, seed, season: autumn }))),
    await row(paletteSeeds.flatMap((seed, i) => [autumn, SUMMER].filter((s) => s !== undefined).map((season) => ({ label: `palette ${i + 1}, ${season === SUMMER ? 'summer' : 'autumn'}, Seed ${seed}`, style, seed, season })))),
    options.season === undefined ? [] : await row(SEEDS.map((seed) => ({ label: `Season ${options.season}, Seed ${seed}`, style, seed, season: Number(options.season) }))),
    winter === undefined ? [] : await row(SEEDS.map((seed) => ({ label: `winter, Seed ${seed}`, style, seed, season: winter }))),
    await row(STYLES.map((name) => ({ label: name, style: name, seed: 1, season: SUMMER }))),
    flowering === undefined ? [] : await row(STYLES.map((name) => ({ label: `${name}, in flower`, style: name, seed: 1, season: flowering }))),
    ripe === undefined ? [] : await row(STYLES.map((name) => ({ label: `${name}, ripe Fruit`, style: name, seed: 1, season: ripe }))),
  ].filter((cells) => cells.length > 0);
  const mime = (path) => `image/${extname(path).slice(1).replace('jpg', 'jpeg')}`;
  const figure = ({ label, path }) => `<figure><img src="data:${mime(path)};base64,${readFileSync(path).toString('base64')}"><figcaption>${label}</figcaption></figure>`;
  const page = await renderer.browser.newPage({ viewport: { width: 1600, height: 900 } });
  await page.setContent(`<style>
    body { margin: 0; background: #fff; font: 600 15px system-ui, sans-serif; } main { width: 1600px; }
    section { display: flex; gap: 6px; } figure { margin: 0; flex: 0 1 auto; } figcaption { padding: 2px 4px 8px; }
    img { display: block; max-width: 100%; height: auto; max-height: 520px; }
  </style><main>${rows.map((cells) => `<section>${cells.map(figure).join('')}</section>`).join('')}</main>`);
  await page.waitForFunction('[...document.images].every((image) => image.complete)');
  const broken = await page.evaluate('[...document.images].filter((image) => image.naturalWidth === 0).length');
  if (broken > 0) throw new Error(`${broken} photo(s) could not be shown: convert them to JPEG or PNG first`);
  mkdirSync(dirname(resolve(out)), { recursive: true });
  await page.locator('main').screenshot({ path: resolve(out), type: 'jpeg', quality: 86 });
  console.log(resolve(out));
} finally {
  await renderer.close();
  rmSync(dir, { recursive: true, force: true });
}
