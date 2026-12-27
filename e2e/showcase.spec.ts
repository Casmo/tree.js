import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import type { HomeHandle } from '../site/src/home';
import { requireBuild, serveStatic } from './static-site';
import { slow } from './slow';

// The home page's Showcase (a live mixed-Species Forest through the Scene Pipeline) in the Pages
// artefact (`npm run build:pages` -> site/dist), served statically under a /tree.js/ sub-path.
const dist = resolve(import.meta.dirname, '../site/dist');
const SITE = 'https://example.test/tree.js/';
const STYLES = ['low-poly', 'stylized', 'realistic', 'painterly', 'whimsical', 'enchanted', 'stylized-painterly'];

test.beforeEach(() => requireBuild(resolve(dist, 'editor/index.html'), 'npm run build:pages'));
// Building and drawing the grove on a software GPU takes a while.
test.describe.configure({ timeout: slow(180_000) });
test.use({ viewport: { width: 1024, height: 700 } });

async function openShowcase(page: Page, query = '') {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await serveStatic(page, { [SITE]: dist });
  await page.goto(SITE + query);
  await page.waitForFunction(() => (window.treeSite as HomeHandle | undefined)?.showcase?.status !== 'loading', null, { timeout: slow(120_000) });
  const showcase = await page.evaluate(() => ({ ...(window.treeSite as HomeHandle).showcase }));
  expect(showcase.error, 'showcase error').toBeUndefined();
  expect(errors).toEqual([]);
  return showcase;
}

const showcaseState = (page: Page) =>
  page.evaluate(() => {
    const { status, style, autoCycling, highlighted } = (window.treeSite as HomeHandle).showcase;
    return { status, style, autoCycling, highlighted };
  });
const strip = (page: Page) => page.getByRole('group', { name: 'Showcase Style' });

test('the Showcase is ready with a mixed-Species forest of all three Habits in the remembered Style, auto-cycling', async ({ page }) => {
  const showcase = await openShowcase(page);
  expect(showcase).toMatchObject({ status: 'ready', style: 'realistic', autoCycling: true, tier: 'full', trees: 48, shrubs: 24 });
  // Some trees wear a Climber, others stand bare.
  expect(showcase.dressed).toBeGreaterThan(0);
  expect(showcase.dressed).toBeLessThan(48);
  await expect(page.locator('.showcase canvas')).toBeVisible();
  await expect(strip(page).getByRole('button')).toHaveText(['Low-poly', 'Stylized', 'Realistic', 'Painterly', 'Whimsical', 'Enchanted', 'Stylized Painterly']);
  await expect(strip(page).getByRole('button', { name: 'Realistic' })).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Shift'); // hold the Style still
  // The canvas shows a picture, not a blank clear colour.
  const shot = await page.locator('.showcase canvas').screenshot();
  expect(shot.byteLength).toBeGreaterThan(20_000);
});

test('the Growth and Season sliders change the forest live, stop auto-cycling and survive a Style switch', async ({ page }) => {
  const workers: string[] = [];
  page.on('worker', (worker) => workers.push(worker.url())); // it ends by itself once idle
  await openShowcase(page, '?style=low-poly');
  // The Variant trees were generated in the Worker, not on the page's own thread.
  expect(workers.some((url) => /variant\.worker/.test(url))).toBe(true);
  const time = () => page.evaluate(() => (({ growth, season, autoCycling }) => ({ growth, season, autoCycling }))((window.treeSite as HomeHandle).showcase));
  const growth = page.getByRole('slider', { name: 'Growth' });
  const season = page.getByRole('slider', { name: 'Season' });
  expect(await time()).toEqual({ growth: 1, season: 0.4, autoCycling: true });
  await expect(season).toHaveAttribute('aria-valuetext', 'Summer');
  await page.keyboard.press('Shift'); // no more drift: only the sliders change the picture
  const canvas = page.locator('.showcase canvas');
  const summer = await canvas.screenshot();
  await season.focus();
  await page.keyboard.press('End');
  await expect(season).toHaveAttribute('aria-valuetext', 'Winter');
  await page.waitForTimeout(500);
  const winter = await canvas.screenshot();
  expect(winter.equals(summer)).toBe(false);
  await growth.fill('0.3');
  await expect(growth).toHaveAttribute('aria-valuetext', '30% grown');
  await page.waitForTimeout(500);
  expect((await canvas.screenshot()).equals(winter)).toBe(false);
  await strip(page).getByRole('button', { name: 'Stylized', exact: true }).click();
  await page.waitForFunction(() => (window.treeSite as HomeHandle).showcase.style === 'stylized', null, { timeout: slow(120_000) });
  expect(await time()).toEqual({ growth: 0.3, season: 1, autoCycling: false });
});

test('the Style strip switches the forest, stops auto-cycling and becomes the remembered Style', async ({ page }) => {
  await openShowcase(page);
  await strip(page).getByRole('button', { name: 'Whimsical' }).click();
  await expect(strip(page).getByRole('button', { name: 'Whimsical' })).toHaveAttribute('aria-pressed', 'true');
  await page.waitForFunction(() => (window.treeSite as HomeHandle).showcase.style === 'whimsical', null, { timeout: slow(120_000) });
  expect(await showcaseState(page)).toMatchObject({ autoCycling: false, style: 'whimsical' });
  expect(await page.evaluate(() => window.treeSite!.style)).toBe('whimsical');
  await expect(page.getByRole('link', { name: 'Browse plants' })).toHaveAttribute('href', 'plants/?style=whimsical');
  await expect(page.locator('.featured-species img').first()).toHaveAttribute('src', 'plants/thumbnails/oak-whimsical.jpg');
  // Remembered across the site.
  await page.goto(`${SITE}plants/`);
  await page.waitForFunction(() => window.treeSite?.status === 'ready');
  expect(await page.evaluate(() => window.treeSite!.style)).toBe('whimsical');
});

test('auto-cycling moves on to the next Style by itself, and stops for good on the first interaction', async ({ page }) => {
  await openShowcase(page);
  await page.waitForFunction(() => (window.treeSite as HomeHandle).showcase.style === 'painterly', null, { timeout: slow(120_000) });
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
  await page.waitForFunction((species) => (window.treeSite as HomeHandle).showcase.highlighted === species, tree!.species, { timeout: slow(30_000) });
  await page.mouse.click(tree!.x, tree!.y);
  await page.waitForURL(`${SITE}plants/${tree!.species}/?style=low-poly`, { timeout: slow(30_000) });
  await expect(page.locator('main.species')).toHaveAttribute('data-species', tree!.species);
});

const findPlant = (page: Page, kind: 'tree' | 'climber' | 'trunk' | 'shrub') => page.evaluate((k) => (window.treeSite as HomeHandle).showcase.findPlant(k), kind);

test('clicking a riding Climber opens the Climber’s Species Page, not its Host Tree’s', async ({ page }) => {
  await openShowcase(page, '?style=low-poly');
  await page.keyboard.press('Shift');
  const climber = await findPlant(page, 'climber');
  expect(climber, 'a riding Climber to click').not.toBeNull();
  // It shares its Host Tree's Plant ID (ADR 0036): the part channel tells the Climber's pixels apart.
  expect(climber!.habit).toBe('climber');
  expect(['common-ivy', 'boston-ivy', 'virginia-creeper', 'climbing-rose']).toContain(climber!.species);
  await page.mouse.move(climber!.x, climber!.y);
  await page.waitForFunction((species) => (window.treeSite as HomeHandle).showcase.highlighted === species, climber!.species, { timeout: slow(30_000) });
  await page.mouse.click(climber!.x, climber!.y);
  await page.waitForURL(`${SITE}plants/${climber!.species}/?style=low-poly`, { timeout: slow(30_000) });
  await expect(page.locator('main.species')).toHaveAttribute('data-species', climber!.species);
  await expect(page.locator('.species-viewer')).toHaveAttribute('data-habit', 'climber');
});

test('clicking the trunk of a tree that wears a Climber opens the Tree’s Species Page', async ({ page }) => {
  await openShowcase(page, '?style=low-poly');
  await page.keyboard.press('Shift');
  const trunk = await findPlant(page, 'trunk');
  expect(trunk, 'a dressed tree’s trunk to click').not.toBeNull();
  expect(trunk).toMatchObject({ habit: 'tree', part: 'bark' });
  expect(['oak', 'birch', 'spruce', 'apple']).toContain(trunk!.species);
  await page.mouse.click(trunk!.x, trunk!.y);
  await page.waitForURL(`${SITE}plants/${trunk!.species}/?style=low-poly`, { timeout: slow(30_000) });
  await expect(page.locator('main.species')).toHaveAttribute('data-species', trunk!.species);
  await expect(page.locator('.species-viewer')).toHaveAttribute('data-habit', 'tree');
});

test('clicking a Shrub opens its Species Page', async ({ page }) => {
  await openShowcase(page, '?style=low-poly');
  await page.keyboard.press('Shift');
  const shrub = await findPlant(page, 'shrub');
  expect(shrub, 'a Shrub to click').not.toBeNull();
  expect(['hydrangea', 'rugosa-rose']).toContain(shrub!.species);
  await page.mouse.click(shrub!.x, shrub!.y);
  await page.waitForURL(`${SITE}plants/${shrub!.species}/?style=low-poly`, { timeout: slow(30_000) });
  await expect(page.locator('.species-viewer')).toHaveAttribute('data-habit', 'shrub');
});

test('the CTAs, the Style links and the featured Species below the Showcase lead to the right pages', async ({ page }) => {
  await serveStatic(page, { [SITE]: dist });
  // Without the live Showcase (its module fails to load), which this test does not need: the page around it still works.
  await page.route(/\/assets\/showcase-[^/]*\.js$/, (route) => route.fulfill({ status: 404, body: 'blocked' }));
  await page.goto(`${SITE}?style=painterly`);
  await page.waitForFunction(() => window.treeSite?.status === 'ready');
  await expect(page.getByRole('link', { name: 'Browse plants' })).toHaveAttribute('href', 'plants/?style=painterly');
  await expect(page.getByRole('link', { name: 'Open Editor' })).toHaveAttribute('href', 'editor/');
  const styleLinks = page.locator('.style-links a');
  await expect(styleLinks).toHaveCount(STYLES.length);
  for (const [i, style] of STYLES.entries()) await expect(styleLinks.nth(i)).toHaveAttribute('href', `styles/?style=painterly#${style}`);
  const cards = page.locator('.featured-species .card-link');
  expect(await cards.count()).toBeGreaterThanOrEqual(4);
  await expect(cards.first()).toHaveAttribute('href', 'plants/oak/?style=painterly');
  await expect(page.locator('.featured-species img').first()).toHaveAttribute('src', 'plants/thumbnails/oak-painterly.jpg');
  // Every link and thumbnail resolves inside the artefact.
  const urls = await page.evaluate(() => [
    ...[...document.querySelectorAll<HTMLAnchorElement>('.home-body a')].map((a) => a.href.split('#')[0]!),
    ...[...document.querySelectorAll<HTMLImageElement>('.featured-species img')].map((img) => img.src),
  ]);
  for (const url of urls) expect(await page.evaluate((u) => fetch(u).then((r) => r.status), url), url).toBe(200);
  await page.waitForFunction(() => (window.treeSite as HomeHandle).showcase.status === 'error');
  await expect(page.locator('.showcase-status')).toHaveText('The live Showcase needs a browser with WebGPU or WebGL2.');
  await cards.first().click();
  await page.waitForURL(`${SITE}plants/oak/?style=painterly`);
});

// Tiers (#179): what the Showcase draws depends on the device and the visitor's preferences.
test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });

  test('the Showcase picks the lighter tier, and a vertical drag on it still scrolls the page', async ({ page }) => {
    const showcase = await openShowcase(page);
    expect(showcase).toMatchObject({ status: 'ready', tier: 'light', autoCycling: true });
    expect(showcase.trees).toBeLessThan(48);
    expect(showcase.trees).toBeGreaterThan(0);
    await expect(page.locator('.showcase canvas')).toBeVisible();
    // Horizontal drags orbit; vertical ones belong to the page (the canvas fills the first screen).
    await expect(page.locator('.showcase canvas')).toHaveCSS('touch-action', 'pan-y');
  });
});

test.describe('with reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('the Showcase neither auto-cycles nor drifts, from the start', async ({ page }) => {
    await serveStatic(page, { [SITE]: dist });
    await page.goto(SITE);
    await page.waitForFunction(() => (window.treeSite as HomeHandle | undefined)?.showcase !== undefined);
    expect(await page.evaluate(() => (window.treeSite as HomeHandle).showcase.autoCycling)).toBe(false);
    await page.waitForFunction(() => (window.treeSite as HomeHandle).showcase.status !== 'loading', null, { timeout: slow(120_000) });
    const showcase = await page.evaluate(() => ({ ...(window.treeSite as HomeHandle).showcase }));
    expect(showcase).toMatchObject({ status: 'ready', tier: 'full', autoCycling: false, drifting: false, style: 'realistic' });
    // Well past a cycle interval, untouched: still the same Style.
    await page.waitForTimeout(9_000);
    expect(await showcaseState(page)).toMatchObject({ autoCycling: false, style: 'realistic' });
  });
});

test('without WebGPU or WebGL2 the promo video and its poster show instead of the Showcase, and the rest of the home page works', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'gpu', { get: () => undefined });
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      return type === 'webgl2' || type === 'webgl' || type === 'webgpu' ? null : getContext.call(this, type as '2d', ...(rest as []));
    } as typeof getContext;
  });
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const requested = await serveStatic(page, { [SITE]: dist });
  await page.goto(`${SITE}?style=whimsical`);
  await page.waitForFunction(() => (window.treeSite as HomeHandle | undefined)?.showcase?.status === 'unsupported');
  expect(errors).toEqual([]);
  // No broken canvas, and the 3D module is never fetched.
  await expect(page.locator('.showcase canvas')).toHaveCount(0);
  expect(requested.filter((url) => /\/assets\/showcase-[^/]*\.js$/.test(url))).toEqual([]);
  const video = page.locator('.showcase video');
  await expect(video).toBeVisible();
  const sources = await video.evaluate((v: HTMLVideoElement) => ({
    poster: v.poster,
    sources: [...v.querySelectorAll('source')].map((s) => s.src),
    muted: v.muted,
    loop: v.loop,
  }));
  expect(sources).toMatchObject({ muted: true, loop: true });
  expect(sources.sources.length).toBeGreaterThan(0);
  for (const url of [sources.poster, ...sources.sources]) expect(await page.evaluate((u) => fetch(u).then((r) => r.status), url), url).toBe(200);
  await expect(page.locator('.showcase-status')).toContainText('WebGPU or WebGL2');
  // No promise of orbiting or clicking trees in a video.
  await expect(page.getByText(/Drag to look around/)).toBeHidden();
  // The rest of the home page: the remembered Style, the CTAs and the featured Species.
  await expect(page.getByRole('link', { name: 'Browse plants' })).toHaveAttribute('href', 'plants/?style=whimsical');
  await page.locator('.featured-species .card-link').first().click();
  await page.waitForURL(`${SITE}plants/oak/?style=whimsical`);
});
