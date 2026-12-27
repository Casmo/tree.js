import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { requireBuild, serveStatic } from './static-site';
import { slow } from './slow';

// The single GitHub Pages artefact (`npm run build:pages` -> site/dist): the Tree Site at the root and
// the Tree Editor at editor/ (ADR 0022), served statically under a /tree.js/ sub-path like Pages does.
const dist = resolve(import.meta.dirname, '../site/dist');
const SITE = 'https://example.test/tree.js/';

const ROUTES = [
  { path: '', heading: 'Procedural trees for three.js', current: 'Home' },
  { path: 'plants/', heading: 'Plants', current: 'Plants' },
  { path: 'styles/', heading: 'Styles', current: 'Styles' },
  { path: 'getting-started/', heading: 'Getting started', current: 'Getting started' },
];

async function sitePage(page: Page) {
  await page.waitForFunction(() => window.treeSite?.status === 'ready');
  return page.evaluate(() => window.treeSite!);
}

// Every test runs in a fresh browser context, so it starts with empty browser storage (a first-time visitor).
test.beforeEach(() => requireBuild(resolve(dist, 'editor/index.html'), 'npm run build:pages'));

for (const { path, heading, current } of ROUTES) {
  test(`the /${path} page exists with the sticky nav`, async ({ page }) => {
    const requested = await serveStatic(page, { [SITE]: dist });
    const response = await page.goto(SITE + path);
    expect(response?.status()).toBe(200);
    await sitePage(page);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(heading);
    const nav = page.getByRole('navigation', { name: 'Main' });
    for (const name of ['Home', 'Plants', 'Styles', 'Getting started', 'Editor', 'GitHub', 'npm', '1.x']) {
      await expect(nav.getByRole('link', { name, exact: true })).toBeVisible();
    }
    await expect(nav.locator('[aria-current="page"]')).toHaveText(current);
    expect(await page.locator('.site-header').evaluate((el) => getComputedStyle(el).position)).toBe('sticky');
    expect(requested.filter((url) => !url.startsWith(SITE) && !url.startsWith('data:'))).toEqual([]);
  });
}

test('every nav link resolves inside the artefact under the sub-path', async ({ page }) => {
  await serveStatic(page, { [SITE]: dist });
  for (const { path } of ROUTES) {
    await page.goto(SITE + path);
    await sitePage(page);
    const hrefs = await page.locator('nav a').evaluateAll((links) => links.map((link) => (link as HTMLAnchorElement).href));
    for (const href of hrefs.filter((url) => url.startsWith('https://example.test/'))) {
      expect(href.startsWith(SITE), href).toBe(true);
      const status = await page.evaluate((url) => fetch(url).then((r) => r.status), href);
      expect(status, href).toBe(200);
    }
  }
});

test('the Tree Editor runs at /editor/ in the artefact', async ({ page }) => {
  await serveStatic(page, { [SITE]: dist });
  await page.goto(`${SITE}editor/?start=oak/realistic&seed=1`);
  await page.waitForFunction(() => window.treeEditor?.status !== undefined && window.treeEditor.status !== 'loading', null, { timeout: slow(60_000) });
  expect(await page.evaluate(() => window.treeEditor.status)).toBe('rendered');
});

test.describe('root forwarding to the Tree Editor', () => {
  for (const query of ['start=oak/realistic&seed=3', 'seed=5', 'growth=0.5', 'season=0.25', 'backend=webgl']) {
    test(`/?${query} forwards to /editor/ with the same parameters`, async ({ page }) => {
      const requested = await serveStatic(page, { [SITE]: dist });
      await page.goto(`${SITE}?${query}`);
      await page.waitForURL((url) => url.pathname === '/tree.js/editor/');
      // The Tree Editor drops its start parameters once loaded, so check the request it was forwarded with.
      expect(requested).toContain(`${SITE}editor/?${query}`);
    });
  }

  test('the home page without Tree Editor parameters stays home', async ({ page }) => {
    await serveStatic(page, { [SITE]: dist });
    await page.goto(`${SITE}?style=painterly`);
    expect(await sitePage(page)).toMatchObject({ page: '', style: 'painterly' });
    expect(new URL(page.url()).pathname).toBe('/tree.js/');
  });
});

test.describe('remembered Style', () => {
  test('is Realistic by default and internal links carry it', async ({ page }) => {
    await serveStatic(page, { [SITE]: dist });
    await page.goto(`${SITE}plants/`);
    expect((await sitePage(page)).style).toBe('realistic');
    await expect(page.getByRole('navigation').getByRole('link', { name: 'Styles' })).toHaveAttribute('href', '../styles/?style=realistic');
    await expect(page.getByRole('navigation').getByRole('link', { name: 'GitHub' })).toHaveAttribute('href', 'https://github.com/Casmo/tree.js');
  });

  test('an explicit ?style= wins and holds across pages', async ({ page }) => {
    await serveStatic(page, { [SITE]: dist });
    await page.goto(`${SITE}plants/?style=painterly`);
    expect((await sitePage(page)).style).toBe('painterly');

    await page.getByRole('navigation').getByRole('link', { name: 'Styles' }).click();
    await page.waitForURL(`${SITE}styles/?style=painterly`);
    expect(await sitePage(page)).toMatchObject({ page: 'styles', style: 'painterly' });

    // A page reached without ?style= keeps the remembered Style.
    await page.goto(`${SITE}getting-started/`);
    expect((await sitePage(page)).style).toBe('painterly');
    await page.goto(SITE);
    expect((await sitePage(page)).style).toBe('painterly');

    // A new explicit ?style= overrides it.
    await page.goto(`${SITE}?style=low-poly`);
    expect((await sitePage(page)).style).toBe('low-poly');
    await page.goto(`${SITE}plants/`);
    expect((await sitePage(page)).style).toBe('low-poly');
  });
});

test.describe('nav keyboard and small screens', () => {
  test('the skip link and every nav link are reachable by keyboard', async ({ page }) => {
    await serveStatic(page, { [SITE]: dist });
    await page.goto(`${SITE}styles/`);
    await sitePage(page);
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
    const order: string[] = [];
    for (let i = 0; i < 9; i++) {
      await page.keyboard.press('Tab');
      order.push(await page.evaluate(() => document.activeElement?.textContent ?? ''));
    }
    expect(order).toEqual(['tree.js', 'Home', 'Plants', 'Styles', 'Getting started', 'Editor', 'GitHub', 'npm', '1.x']);
  });

  test('on a phone the links fold behind a Menu button that opens and closes by keyboard', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 700 });
    await serveStatic(page, { [SITE]: dist });
    await page.goto(`${SITE}plants/`);
    await sitePage(page);
    const menu = page.getByRole('button', { name: 'Menu' });
    const plants = page.getByRole('navigation').getByRole('link', { name: 'Plants' });
    await expect(menu).toHaveAttribute('aria-expanded', 'false');
    await expect(plants).toBeHidden();

    await menu.focus();
    await page.keyboard.press('Enter');
    await expect(menu).toHaveAttribute('aria-expanded', 'true');
    await expect(plants).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('navigation').getByRole('link', { name: 'Home' })).toBeFocused();

    await page.keyboard.press('Escape');
    await expect(menu).toHaveAttribute('aria-expanded', 'false');
    await expect(menu).toBeFocused();
    await expect(plants).toBeHidden();
  });
});
