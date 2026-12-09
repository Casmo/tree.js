import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { speciesIds, speciesPath } from '../scripts/generate-species.mjs';
import { requireBuild, serveStatic } from './static-site';

// The prerendered Species Pages (/plants/<species-id>/) in the built Pages artefact
// (`npm run build:pages` -> site/dist), served statically under a /tree.js/ sub-path like GitHub Pages does.
const dist = resolve(import.meta.dirname, '../site/dist');
const SITE = 'https://example.test/tree.js/';

interface SpeciesData {
  id: string;
  name: string;
  habit: 'tree' | 'climber' | 'shrub';
  scientificName: string;
  description: string;
}
const SPECIES: SpeciesData[] = speciesIds().map((id) => JSON.parse(readFileSync(speciesPath(id), 'utf8')));

test.beforeEach(() => requireBuild(resolve(dist, 'editor/index.html'), 'npm run build:pages'));

async function openSpecies(page: Page, id: string, query = '') {
  await serveStatic(page, { [SITE]: dist });
  const response = await page.goto(`${SITE}plants/${id}/${query}`);
  expect(response?.status()).toBe(200);
  await page.waitForFunction(() => window.treeSite?.status === 'ready');
}

const snippet = (page: Page) => page.locator('.species-snippet code');

test.describe('the static HTML, before any JS runs', () => {
  test.use({ javaScriptEnabled: false });

  for (const species of SPECIES) {
    test(`/plants/${species.id}/ is a page for ${species.name}`, async ({ page }) => {
      await serveStatic(page, { [SITE]: dist });
      const response = await page.goto(`${SITE}plants/${species.id}/`);
      expect(response?.status()).toBe(200);
      await expect(page).toHaveTitle(`${species.name} (${species.scientificName}) - tree.js`);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(species.name);
      await expect(page.locator('.species-scientific')).toHaveText(species.scientificName);
      await expect(page.locator('.species-description')).toHaveText(species.description);
      await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', species.description);
      // A Tree's first fact is its Form, a Climber's how it climbs, a Shrub's its Habit.
      const first = { tree: 'Form', climber: 'How it climbs', shrub: 'Habit' }[species.habit];
      await expect(page.locator('.species-facts dt')).toHaveText([first, 'Leaf Type', 'Bark Type', 'Fruit Type']);
      await expect(page.locator('.species-image')).toHaveAttribute('src', `../thumbnails/${species.id}-realistic.jpg`);
      await expect(page.locator('.species-image')).toHaveAttribute('alt', `${species.name} in the Realistic Style`);
      await expect(page.getByRole('navigation', { name: 'Main' }).locator('[aria-current="page"]')).toHaveText('Plants');
    });
  }

  test("a Climber's page says how it climbs, and its snippet grows it over a wall", async ({ page }) => {
    await serveStatic(page, { [SITE]: dist });
    for (const [id, climbs] of [['common-ivy', 'Clings'], ['chinese-wisteria', 'Twines'], ['climbing-rose', 'Scrambles']]) {
      await page.goto(`${SITE}plants/${id}/`);
      await expect(page.locator('.species-facts div').first()).toHaveText(`How it climbs${climbs}`);
    }
    await expect(snippet(page)).toContainText('createPlant(realistic.apply(climbingRose), { seed: 1, host: { objects: [wall] } });');
  });

  test('the facts and the snippet are in the HTML', async ({ page }) => {
    await serveStatic(page, { [SITE]: dist });
    await page.goto(`${SITE}plants/douglas-fir/`);
    await expect(page.locator('.species-facts dd')).toHaveText(['Conifer', 'Needle', 'Furrowed', 'Cone']);
    await expect(snippet(page)).toContainText('createTree(realistic.apply(douglasFir), { seed: 1 });');
  });
});

test('the page shows the image and snippet in the remembered Style, with a working copy button', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await openSpecies(page, 'oak', '?style=low-poly');
  expect(await page.evaluate(() => window.treeSite)).toMatchObject({ page: 'plants', style: 'low-poly', species: 'oak', seed: 1 });
  const image = page.locator('.species-image');
  await expect(image).toHaveAttribute('src', '../thumbnails/oak-low-poly.jpg');
  await expect(image).toHaveAttribute('alt', 'Oak in the Low-poly Style');
  await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBe(400);
  await expect(snippet(page)).toHaveText(
    [
      "import { createTree } from '@casmo/tree.js';",
      "import { oak } from '@casmo/tree.js/species';",
      "import lowPoly from '@casmo/tree.js/styles/low-poly';",
      '',
      'const tree = createTree(lowPoly.apply(oak), { seed: 1 });',
      'scene.add(tree);',
    ].join('\n'),
  );
  await page.getByRole('button', { name: 'Copy code' }).click();
  await expect(page.locator('.species-snippet').getByRole('status')).toHaveText('Copied');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(await snippet(page).textContent());

  // The remembered Style carries over to the next Species Page, even without ?style=.
  await page.goto(`${SITE}plants/birch/`);
  await page.waitForFunction(() => window.treeSite?.status === 'ready');
  await expect(snippet(page)).toContainText('createTree(lowPoly.apply(birch), { seed: 1 });');
  await expect(page.locator('.species-facts dd').last()).toHaveText('None');
});

test('a Catalogue card opens the matching Species Page in the Catalogue Style', async ({ page }) => {
  await serveStatic(page, { [SITE]: dist });
  await page.goto(`${SITE}plants/?style=painterly`);
  await page.waitForFunction(() => window.treeSite?.status === 'ready');
  await page.getByRole('link', { name: /^Douglas Fir/ }).click();
  await page.waitForURL(`${SITE}plants/douglas-fir/?style=painterly`);
  await page.waitForFunction(() => window.treeSite?.status === 'ready');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Douglas Fir');
  await expect(page.locator('.species-image')).toHaveAttribute('src', '../thumbnails/douglas-fir-painterly.jpg');
  // And back: the page links to the Catalogue, carrying the Style.
  await expect(page.getByRole('link', { name: 'All plants' })).toHaveAttribute('href', '../?style=painterly');
});

test('the page fits a phone screen', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await openSpecies(page, 'sequoia');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  const image = await page.locator('.species-image').boundingBox();
  const facts = await page.locator('.species-facts').boundingBox();
  // Stacked: the image above the text, each the full width of the page.
  expect(facts!.y).toBeGreaterThan(image!.y + image!.height - 1);
  expect(image!.width).toBeGreaterThan(300);
});
