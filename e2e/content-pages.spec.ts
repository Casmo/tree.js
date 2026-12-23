import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { requireBuild, serveStatic } from './static-site';

// The Styles and Getting started pages in the Pages artefact (`npm run build:pages` -> site/dist),
// served under a /tree.js/ sub-path like GitHub Pages does.
const dist = resolve(import.meta.dirname, '../site/dist');
const SITE = 'https://example.test/tree.js/';
const STYLES = ['Low-poly', 'Stylized', 'Realistic', 'Painterly', 'Whimsical', 'Enchanted', 'Stylized Painterly'];

async function open(page: Page, path: string) {
  await serveStatic(page, { [SITE]: dist });
  await page.goto(SITE + path);
  await page.waitForFunction(() => window.treeSite?.status === 'ready');
}

test.beforeEach(() => requireBuild(resolve(dist, 'editor/index.html'), 'npm run build:pages'));

test.describe('Styles page', () => {
  test('has a section per Style with an explanation and Species images linking to their Species Page in that Style', async ({ page }) => {
    await open(page, 'styles/');
    const sections = page.locator('section.style-section');
    await expect(sections).toHaveCount(7);
    await expect(page.getByRole('heading', { level: 2 })).toHaveText(STYLES);
    for (const [index, label] of STYLES.entries()) {
      const section = page.getByRole('region', { name: label, exact: true });
      await expect(section).toBeVisible();
      await expect(section.locator('.style-summary')).not.toBeEmpty();
      const style = (await sections.nth(index).getAttribute('data-style'))!;
      const links = section.getByRole('link');
      expect(await links.count()).toBeGreaterThanOrEqual(3);
      for (const href of await links.evaluateAll((all) => all.map((a) => (a as HTMLAnchorElement).href))) {
        expect(href).toMatch(new RegExp(`^${SITE}plants/[a-z-]+/\\?style=${style}$`));
      }
    }
    // Every example image loads from the Catalogue's thumbnails.
    const images = page.locator('.style-section img');
    for (let i = 0; i < (await images.count()); i++) await images.nth(i).scrollIntoViewIfNeeded();
    await expect.poll(() => images.evaluateAll((all) => all.filter((img) => !(img as HTMLImageElement).complete || (img as HTMLImageElement).naturalWidth === 0).length)).toBe(0);
  });

  test('the Species links keep their own Style, not the remembered one', async ({ page }) => {
    await open(page, 'styles/?style=whimsical');
    await expect(page.getByRole('region', { name: 'Low-poly', exact: true }).getByRole('link').first()).toHaveAttribute('href', '../plants/oak/?style=low-poly');
    await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Plants', exact: true })).toHaveAttribute('href', '../plants/?style=whimsical');
  });

  test('the Style index jumps to a section', async ({ page }) => {
    await open(page, 'styles/');
    await page.getByRole('navigation', { name: 'Styles on this page' }).getByRole('link', { name: 'Enchanted' }).click();
    await expect(page).toHaveURL(/#enchanted$/);
    await expect(page.getByRole('heading', { name: 'Enchanted', level: 2 })).toBeInViewport();
  });
});

test.describe('Getting started page', () => {
  test('shows the install command, the first-tree example and a link to the guide', async ({ page }) => {
    await open(page, 'getting-started/');
    await expect(page.getByRole('heading', { level: 2 })).toHaveText(['1. Install', '2. Grow your first tree', '3. Next steps']);
    await expect(page.locator('#install-command')).toHaveText('npm install @casmo/tree.js three');
    const example = readFileSync(resolve(import.meta.dirname, '../site/src/first-tree.example.ts'), 'utf8');
    const code = (await page.locator('#first-tree-code').textContent())!;
    expect(code.startsWith("import * as THREE from 'three/webgpu';")).toBe(true);
    expect(example.trimEnd().endsWith(code)).toBe(true);
    await expect(page.getByRole('link', { name: 'full guide' })).toHaveAttribute('href', 'https://github.com/Casmo/tree.js/blob/main/docs/guide.md');
  });

  test('the example can be copied to the clipboard', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'https://example.test' });
    await open(page, 'getting-started/');
    await page.getByRole('button', { name: 'Copy the example' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Copied' })).toHaveText('Copied the example to the clipboard.');
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied).toBe(await page.locator('#first-tree-code').textContent());
  });

  test('on a phone the code scrolls inside its block instead of widening the page', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 740 });
    await open(page, 'getting-started/');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
    expect(await page.locator('.code-block pre').nth(1).evaluate((pre) => pre.scrollWidth > pre.clientWidth)).toBe(true);
  });
});

test('the Styles page fits a phone screen', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 740 });
  await open(page, 'styles/');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});
