import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import type { HomeHandle } from '../site/src/home';
import { requireBuild, serveStatic } from './static-site';

// The home page's Showcase (a live mixed-Species Forest through the Scene Pipeline) in the Pages
// artefact (`npm run build:pages` -> site/dist), served statically under a /tree.js/ sub-path.
const dist = resolve(import.meta.dirname, '../site/dist');
const SITE = 'https://example.test/tree.js/';
const STYLES = ['low-poly', 'stylized', 'realistic', 'painterly', 'whimsical', 'enchanted', 'stylized-painterly'];

test.beforeEach(() => requireBuild(resolve(dist, 'editor/index.html'), 'npm run build:pages'));
// Building and drawing the grove on a software GPU takes a while.
test.describe.configure({ timeout: 180_000 });
test.use({ viewport: { width: 1024, height: 700 } });

async function openShowcase(page: Page, query = '') {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await serveStatic(page, { [SITE]: dist });
  await page.goto(SITE + query);
  await page.waitForFunction(() => (window.treeSite as HomeHandle | undefined)?.showcase?.status !== 'loading', null, { timeout: 120_000 });
  const showcase = await page.evaluate(() => ({ ...(window.treeSite as HomeHandle).showcase }));
  expect(showcase.error, 'showcase error').toBeUndefined();
  expect(errors).toEqual([]);
  return showcase;
}

const showcaseState = (page: Page) =>
  page.evaluate(() => {
    const { status, style, autoCycling, hovered } = (window.treeSite as HomeHandle).showcase;
    return { status, style, autoCycling, hovered };
  });
const strip = (page: Page) => page.getByRole('group', { name: 'Showcase Style' });

test('the Showcase is ready with a mixed-Species forest in the remembered Style, auto-cycling', async ({ page }) => {
  const showcase = await openShowcase(page);
  expect(showcase).toMatchObject({ status: 'ready', style: 'realistic', autoCycling: true, tier: 'full', trees: 48 });
  await expect(page.locator('.showcase canvas')).toBeVisible();
  await expect(strip(page).getByRole('button')).toHaveText(['Low-poly', 'Stylized', 'Realistic', 'Painterly', 'Whimsical', 'Enchanted', 'Stylized Painterly']);
  await expect(strip(page).getByRole('button', { name: 'Realistic' })).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Shift'); // hold the Style still
  // The canvas shows a picture, not a blank clear colour.
  const shot = await page.locator('.showcase canvas').screenshot();
  expect(shot.byteLength).toBeGreaterThan(20_000);
});

test('the Style strip switches the forest, stops auto-cycling and becomes the remembered Style', async ({ page }) => {
  await openShowcase(page);
  await strip(page).getByRole('button', { name: 'Whimsical' }).click();
  await expect(strip(page).getByRole('button', { name: 'Whimsical' })).toHaveAttribute('aria-pressed', 'true');
  await page.waitForFunction(() => (window.treeSite as HomeHandle).showcase.style === 'whimsical', null, { timeout: 120_000 });
  expect(await showcaseState(page)).toMatchObject({ autoCycling: false, style: 'whimsical' });
  expect(await page.evaluate(() => window.treeSite!.style)).toBe('whimsical');
  await expect(page.getByRole('link', { name: 'Browse trees' })).toHaveAttribute('href', 'trees/?style=whimsical');
  await expect(page.locator('.featured-species img').first()).toHaveAttribute('src', 'trees/thumbnails/oak-whimsical.jpg');
  // Remembered across the site.
  await page.goto(`${SITE}trees/`);
  await page.waitForFunction(() => window.treeSite?.status === 'ready');
  expect(await page.evaluate(() => window.treeSite!.style)).toBe('whimsical');
});

test('auto-cycling moves on to the next Style by itself, and stops for good on the first interaction', async ({ page }) => {
  await openShowcase(page);
  await page.waitForFunction(() => (window.treeSite as HomeHandle).showcase.style === 'painterly', null, { timeout: 120_000 });
  await expect(strip(page).getByRole('button', { name: 'Painterly', exact: true })).toHaveAttribute('aria-pressed', 'true');
  expect((await showcaseState(page)).autoCycling).toBe(true);

  await page.keyboard.press('Shift');
  const after = await showcaseState(page);
  expect(after.autoCycling).toBe(false);
  // Well past another interval: the Style stays put.
  await page.waitForTimeout(12_000);
  const pressed = await strip(page).locator('[aria-pressed="true"]').textContent();
  expect(await showcaseState(page)).toMatchObject({ autoCycling: false, style: after.style });
  expect(pressed?.toLowerCase().replace(' ', '-')).toBe(after.style);
});

test('a pointer interaction also stops auto-cycling', async ({ page }) => {
  await openShowcase(page);
  const box = (await page.locator('.showcase canvas').boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height - 20);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 80, box.y + box.height - 20, { steps: 4 });
  await page.mouse.up();
  expect((await showcaseState(page)).autoCycling).toBe(false);
});

test('hovering a tree Highlights it, and clicking it opens its Species Page in the current Style', async ({ page }) => {
  await openShowcase(page, '?style=low-poly');
  // A key press stops the auto-cycle and the camera drift, so the tree stays where it is found.
  await page.keyboard.press('Shift');
  const tree = await page.evaluate(() => (window.treeSite as HomeHandle).showcase.findTree());
  expect(tree, 'a tree to click').not.toBeNull();
  await page.mouse.move(tree!.x, tree!.y);
  await page.waitForFunction((species) => (window.treeSite as HomeHandle).showcase.hovered === species, tree!.species, { timeout: 30_000 });
  await page.mouse.click(tree!.x, tree!.y);
  await page.waitForURL(`${SITE}trees/${tree!.species}/?style=low-poly`, { timeout: 30_000 });
  await expect(page.locator('main.species')).toHaveAttribute('data-species', tree!.species);
});

test('the CTAs, the Style links and the featured Species below the Showcase lead to the right pages', async ({ page }) => {
  await serveStatic(page, { [SITE]: dist });
  // Without the live Showcase (its module fails to load), which this test does not need: the page around it still works.
  await page.route(/\/assets\/showcase-[^/]*\.js$/, (route) => route.fulfill({ status: 404, body: 'blocked' }));
  await page.goto(`${SITE}?style=painterly`);
  await page.waitForFunction(() => window.treeSite?.status === 'ready');
  await expect(page.getByRole('link', { name: 'Browse trees' })).toHaveAttribute('href', 'trees/?style=painterly');
  await expect(page.getByRole('link', { name: 'Open Editor' })).toHaveAttribute('href', 'editor/');
  const styleLinks = page.locator('.style-links a');
  await expect(styleLinks).toHaveCount(STYLES.length);
  for (const [i, style] of STYLES.entries()) await expect(styleLinks.nth(i)).toHaveAttribute('href', `styles/?style=painterly#${style}`);
  const cards = page.locator('.featured-species .card-link');
  expect(await cards.count()).toBeGreaterThanOrEqual(4);
  await expect(cards.first()).toHaveAttribute('href', 'trees/oak/?style=painterly');
  await expect(page.locator('.featured-species img').first()).toHaveAttribute('src', 'trees/thumbnails/oak-painterly.jpg');
  // Every link and thumbnail resolves inside the artefact.
  const urls = await page.evaluate(() => [
    ...[...document.querySelectorAll<HTMLAnchorElement>('.home-body a')].map((a) => a.href.split('#')[0]!),
    ...[...document.querySelectorAll<HTMLImageElement>('.featured-species img')].map((img) => img.src),
  ]);
  for (const url of urls) expect(await page.evaluate((u) => fetch(u).then((r) => r.status), url), url).toBe(200);
  await page.waitForFunction(() => (window.treeSite as HomeHandle).showcase.status === 'error');
  await expect(page.locator('.showcase-status')).toHaveText('The live Showcase needs a browser with WebGPU or WebGL2.');
  await cards.first().click();
  await page.waitForURL(`${SITE}trees/oak/?style=painterly`);
});
