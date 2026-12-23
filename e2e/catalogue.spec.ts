import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { requireBuild, serveStatic } from './static-site';
import { speciesIds } from '../scripts/generate-species.mjs';

// The Catalogue (/plants/) in the built Pages artefact (`npm run build:pages` -> site/dist), served
// statically under a /tree.js/ sub-path like GitHub Pages does.
const dist = resolve(import.meta.dirname, '../site/dist');
const SITE = 'https://example.test/tree.js/';
const CATALOGUE = `${SITE}plants/`;

test.beforeEach(() => requireBuild(resolve(dist, 'editor/index.html'), 'npm run build:pages'));

async function openCatalogue(page: Page, query = '') {
  const requested = await serveStatic(page, { [SITE]: dist });
  await page.goto(CATALOGUE + query);
  await page.waitForFunction(() => window.treeSite?.status === 'ready');
  return requested;
}

const cards = (page: Page) => page.locator('.card');
const names = (page: Page) => page.locator('.card-name').allTextContents();
const group = (page: Page, name: string) => page.getByRole('region', { name: new RegExp(`^${name}`) });
const search = (page: Page) => page.getByRole('searchbox', { name: 'Search by name' });
const chip = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const params = (page: Page) => Object.fromEntries(new URL(page.url()).searchParams);

test('shows all 45 Species as image cards, grouped by Habit, with broadleaf and conifer inside Trees', async ({ page }) => {
  const requested = await openCatalogue(page);
  await expect(cards(page)).toHaveCount(45);
  // Trees, Climbers and Shrubs, with the Form subgroups inside Trees only.
  await expect(page.locator('.catalogue-group')).toHaveCount(3);
  await expect(group(page, 'Trees').locator('.card')).toHaveCount(29);
  await expect(group(page, 'Climbers').locator('.card')).toHaveCount(6);
  await expect(group(page, 'Shrubs').locator('.card')).toHaveCount(10);
  await expect(group(page, 'Climbers').getByRole('heading', { level: 3 })).toHaveCount(0);
  await expect(group(page, 'Trees').getByRole('heading', { level: 3 })).toHaveText(['Broadleaf 21', 'Conifer 8']);
  await expect(group(page, 'Broadleaf').locator('.card')).toHaveCount(21);
  await expect(group(page, 'Conifer').locator('.card-name')).toHaveText(['Cedar', 'Douglas Fir', 'Hemlock', 'Juniper', 'Pine', 'Redwood', 'Sequoia', 'Spruce']);
  await expect(page.getByRole('status')).toHaveText('45 plants');
  // Each card is one link to its Species Page carrying the Style, with its English and Scientific Name.
  const oak = page.getByRole('link', { name: /^Oak Quercus robur/ });
  await expect(oak).toHaveAttribute('href', 'oak/?style=realistic');
  // The thumbnails are real images from the artefact, not live 3D.
  const thumb = oak.locator('img');
  await expect(thumb).toHaveAttribute('src', 'thumbnails/oak-realistic.jpg');
  await thumb.scrollIntoViewIfNeeded();
  await expect.poll(() => thumb.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBe(400);
  await expect(page.locator('canvas')).toHaveCount(0);
  expect(requested.filter((url) => !url.startsWith(SITE))).toEqual([]);
});

test('Leaf Type chips narrow the cards (any chosen type) and are kept in the URL', async ({ page }) => {
  await openCatalogue(page);
  await chip(page, 'Needle').click();
  await expect(chip(page, 'Needle')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => names(page)).toEqual(['Douglas Fir', 'Hemlock', 'Pine', 'Redwood', 'Spruce', 'Lavender']);
  await expect(group(page, 'Broadleaf')).toHaveCount(0);
  await chip(page, 'Lobed').click();
  await expect.poll(() => names(page)).toEqual(['Oak', 'Red Oak', 'White Oak', 'Douglas Fir', 'Hemlock', 'Pine', 'Redwood', 'Spruce', 'Boston Ivy', 'Common Ivy', 'Lavender']);
  expect(params(page)).toMatchObject({ leaf: 'lobed,needle' });
  await chip(page, 'Needle').click();
  await expect.poll(() => names(page)).toEqual(['Oak', 'Red Oak', 'White Oak', 'Boston Ivy', 'Common Ivy']);
});

test('the Habit filter narrows the cards to the chosen Habits and is kept in the URL', async ({ page }) => {
  await openCatalogue(page);
  // A chip per Habit that has Species.
  await expect(page.getByRole('group', { name: 'Habit' }).getByRole('button')).toHaveText(['Trees', 'Climbers', 'Shrubs']);
  await chip(page, 'Climbers').click();
  await expect(chip(page, 'Climbers')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => names(page)).toEqual(['Boston Ivy', 'Chinese Wisteria', 'Clematis montana', "Climbing Rose 'New Dawn'", 'Common Ivy', 'Virginia Creeper']);
  expect(params(page)).toMatchObject({ habit: 'climber' });
  await expect(page.locator('.filters-toggle')).toHaveText('Filters (1)');
  // Climber cards show the Climber on the wall Demo Host (the gallery's renders).
  await expect(page.getByRole('link', { name: /^Common Ivy/ }).locator('img')).toHaveAttribute('src', 'thumbnails/common-ivy-realistic.jpg');
  await openCatalogue(page, '?habit=tree,shrub');
  await expect(cards(page)).toHaveCount(39);
  await expect(group(page, 'Climbers')).toHaveCount(0);
});

test('the Fruit chip shows only Species that bear Fruit', async ({ page }) => {
  await openCatalogue(page);
  await chip(page, 'Bears Fruit').click();
  await expect(cards(page)).toHaveCount(33);
  const shown = await names(page);
  for (const bare of ['Ash', 'Beech', 'Birch', 'Elm', 'Maple', 'Teak', 'Hydrangea']) expect(shown).not.toContain(bare);
  expect(params(page)).toMatchObject({ fruit: '1' });
});

test('the search narrows by English or Scientific Name', async ({ page }) => {
  await openCatalogue(page);
  await search(page).fill('oak');
  await expect.poll(() => names(page)).toEqual(['Oak', 'Red Oak', 'White Oak']);
  await expect(page.getByRole('status')).toHaveText('3 plants');
  await search(page).fill('Prunus');
  await expect.poll(() => names(page)).toEqual(['Almond', 'Cherry', 'Peach', 'Plum']);
  expect(params(page)).toMatchObject({ q: 'Prunus' });
});

test('a filtered URL restores the filters', async ({ page }) => {
  await openCatalogue(page, '?leaf=compound&fruit=1&q=a&style=painterly');
  await expect(chip(page, 'Compound')).toHaveAttribute('aria-pressed', 'true');
  await expect(chip(page, 'Bears Fruit')).toHaveAttribute('aria-pressed', 'true');
  await expect(search(page)).toHaveValue('a');
  await expect(page.getByRole('combobox', { name: 'Style' })).toHaveValue('painterly');
  await expect.poll(() => names(page)).toEqual(['Hickory', 'Mahogany', 'Walnut', 'Chinese Wisteria', 'Clematis montana', "Climbing Rose 'New Dawn'", 'Elderberry', 'Rugosa Rose']);
  await expect(page.locator('.card-thumb').first()).toHaveAttribute('src', 'thumbnails/hickory-painterly.jpg');
});

test('when nothing matches, an empty state offers to reset the filters', async ({ page }) => {
  await openCatalogue(page);
  await chip(page, 'Scale').click();
  await search(page).fill('fir');
  await expect(cards(page)).toHaveCount(0);
  const empty = page.getByRole('heading', { name: 'No plants match these filters' });
  await expect(empty).toBeVisible();
  await expect(page.getByRole('status')).toHaveText('0 plants');
  await page.locator('#catalogue-empty').getByRole('button', { name: 'Reset filters' }).click();
  await expect(cards(page)).toHaveCount(45);
  await expect(empty).toBeHidden();
  await expect(search(page)).toHaveValue('');
  await expect(chip(page, 'Scale')).toHaveAttribute('aria-pressed', 'false');
  expect(params(page)).toEqual({ style: 'realistic' });
});

test('the Style filter swaps every thumbnail, and becomes the remembered Style', async ({ page }) => {
  await openCatalogue(page);
  await page.getByRole('combobox', { name: 'Style' }).selectOption('low-poly');
  const thumbs = page.locator('.card-thumb');
  await expect(thumbs).toHaveCount(45);
  const sources = await thumbs.evaluateAll((imgs) => imgs.map((img) => img.getAttribute('src')));
  expect(sources.every((src) => /^thumbnails\/[a-z-]+-low-poly\.jpg$/.test(src!)), sources.join()).toBe(true);
  await expect(page.getByRole('link', { name: /^Pine/ })).toHaveAttribute('href', 'pine/?style=low-poly');
  expect(params(page)).toMatchObject({ style: 'low-poly' });
  expect(await page.evaluate(() => window.treeSite?.style)).toBe('low-poly');
  // The nav links carry it, and another page keeps it.
  await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Styles' })).toHaveAttribute('href', '../styles/?style=low-poly');
  await page.goto(`${SITE}styles/`);
  await page.waitForFunction(() => window.treeSite?.status === 'ready');
  expect(await page.evaluate(() => window.treeSite?.style)).toBe('low-poly');
});

test('the Catalogue opens in the remembered Style', async ({ page }) => {
  await serveStatic(page, { [SITE]: dist });
  await page.goto(`${SITE}?style=enchanted`);
  await page.waitForFunction(() => window.treeSite?.status === 'ready');
  await page.goto(CATALOGUE);
  await page.waitForFunction(() => window.treeSite?.status === 'ready');
  await expect(page.getByRole('combobox', { name: 'Style' })).toHaveValue('enchanted');
  await expect(page.locator('.card-thumb').first()).toHaveAttribute('src', 'thumbnails/almond-enchanted.jpg');
});

test('chips, the search field and cards are reachable by keyboard', async ({ page }) => {
  await openCatalogue(page);
  await search(page).focus();
  await page.keyboard.press('Tab');
  await expect(chip(page, 'Trees')).toBeFocused();
  for (const next of ['Climbers', 'Shrubs', 'Broad']) {
    await page.keyboard.press('Tab');
    await expect(chip(page, next)).toBeFocused();
  }
  await page.keyboard.press('Space');
  await expect(chip(page, 'Broad')).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('link', { name: /^Almond/ }).focus();
  await expect(page.getByRole('link', { name: /^Almond/ })).toBeFocused();
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('the filters collapse into a sheet opened by a Filters button', async ({ page }) => {
    await openCatalogue(page);
    const toggle = page.getByRole('button', { name: 'Filters', exact: true });
    await expect(toggle).toBeVisible();
    await expect(search(page)).toBeHidden();
    await expect(cards(page).first()).toBeVisible();
    // Two cards side by side, the grid fits the screen.
    const [first, second] = await cards(page).evaluateAll((els) => els.slice(0, 2).map((el) => el.getBoundingClientRect().top));
    expect(first).toBe(second);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const sheet = page.getByRole('search', { name: 'Filter plants' });
    await expect(sheet).toBeVisible();
    const box = (await sheet.boundingBox())!;
    expect(box.y + box.height).toBeCloseTo(844, 0);
    await chip(page, 'Needle').click();
    await expect(cards(page)).toHaveCount(6);
    await sheet.getByRole('button', { name: 'Show plants' }).click();
    await expect(sheet).toBeHidden();
    await expect(page.getByRole('button', { name: 'Filters (1)' })).toBeFocused();

    await page.getByRole('button', { name: 'Filters (1)' }).click();
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
  });
});

test.describe('the old /trees/ URLs', () => {
  test('the old Catalogue forwards to /plants/, keeping its filters', async ({ page }) => {
    await serveStatic(page, { [SITE]: dist });
    await page.goto(`${SITE}trees/?leaf=needle&style=painterly`);
    await page.waitForURL(`${CATALOGUE}?leaf=needle&style=painterly`);
    await page.waitForFunction(() => window.treeSite?.status === 'ready');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Plants');
    await expect.poll(() => names(page)).toEqual(['Douglas Fir', 'Hemlock', 'Pine', 'Redwood', 'Spruce', 'Lavender']);
  });

  test('every old Species Page forwards to its /plants/ page, keeping the query and hash', async ({ page }) => {
    await serveStatic(page, { [SITE]: dist });
    await page.goto(`${SITE}trees/birch/?style=whimsical&seed=7#viewer`);
    await page.waitForURL(`${SITE}plants/birch/?style=whimsical&seed=7#viewer`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Birch');
    for (const id of speciesIds()) {
      await page.goto(`${SITE}trees/${id}/`, { waitUntil: 'commit' });
      await page.waitForURL(`${SITE}plants/${id}/`, { waitUntil: 'commit' });
    }
  });

  test('the old Catalogue thumbnails of the Tree Species are still served', async ({ page }) => {
    await serveStatic(page, { [SITE]: dist });
    const response = await page.goto(`${SITE}trees/thumbnails/oak-low-poly.jpg`);
    expect(response?.status()).toBe(200);
    expect(response?.headers()['content-type']).toContain('image/jpeg');
  });
});
