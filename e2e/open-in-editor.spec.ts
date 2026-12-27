import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { requireBuild, serveStatic } from './static-site';
import { slow } from './slow';

// "Open in Editor" from the Tree Site: the Species Page button, the E key and the Catalogue card
// shortcut open the Tree Editor in the same tab with the same Species, Style, Seed, Growth and Season.
// Runs against the built Pages artefact (`npm run build:pages` -> site/dist) under /tree.js/.
const dist = resolve(import.meta.dirname, '../site/dist');
const SITE = 'https://example.test/tree.js/';

test.beforeEach(() => requireBuild(resolve(dist, 'editor/index.html'), 'npm run build:pages'));
test.describe.configure({ timeout: slow(90_000) });

async function open(page: Page, path: string) {
  await serveStatic(page, { [SITE]: dist });
  const response = await page.goto(`${SITE}${path}`);
  expect(response?.status()).toBe(200);
}

/** Opens a Species Page and waits for its Viewer to be drawn. */
async function openViewer(page: Page, path: string) {
  await open(page, `plants/${path}`);
  await page.waitForFunction(() => window.treeSite?.viewer?.status === 'ready', null, { timeout: slow(60_000) });
}

/** Waits for the Tree Editor (same tab) and returns what it loaded. */
async function editorState(page: Page) {
  await page.waitForURL(`${SITE}editor/**`);
  await page.waitForFunction(() => window.treeEditor?.store !== undefined, null, { timeout: slow(60_000) });
  const state = await page.evaluate(() => window.treeEditor.store!.state);
  return { source: state.source, species: state.definition.species, seed: state.seed, growth: state.growth, season: state.season };
}

test('the Species Page button opens the Tree Editor on what the Viewer shows', async ({ page }) => {
  await openViewer(page, 'apple/?style=low-poly&seed=42&time=20&wind=0&snow=0.5');
  await page.getByRole('slider', { name: 'Growth' }).fill('0.5');
  await page.getByRole('slider', { name: 'Season' }).fill('0.8');
  const pages = page.context().pages().length;
  await page.getByRole('link', { name: 'Open in Editor' }).click();
  expect(await editorState(page)).toEqual({ source: 'apple/low-poly', species: 'apple', seed: 42, growth: 0.5, season: 0.8 });
  expect(page.context().pages()).toHaveLength(pages); // same tab
});

test('the E key on a Species Page opens the Tree Editor, after a Style change and a New Seed', async ({ page }) => {
  await openViewer(page, 'oak/');
  await page.getByRole('combobox', { name: 'Style' }).selectOption('painterly');
  await page.getByRole('button', { name: 'New Seed' }).click();
  await page.waitForFunction(() => window.treeSite?.viewer?.status === 'ready', null, { timeout: slow(60_000) });
  const { seed } = await page.evaluate(() => window.treeSite!.viewer!.state);
  expect(seed).not.toBe(1);
  await page.locator('h1').click(); // focus out of the controls
  await page.keyboard.press('e');
  expect(await editorState(page)).toEqual({ source: 'oak/painterly', species: 'oak', seed, growth: 1, season: 0.37 });
});

test('the E key does nothing while typing in a text field', async ({ page }) => {
  await openViewer(page, 'oak/');
  await page.evaluate(() => document.querySelector('.species-info')!.append(Object.assign(document.createElement('input'), { type: 'text', id: 'typing' })));
  await page.locator('#typing').pressSequentially('tree');
  await expect(page.locator('#typing')).toHaveValue('tree');
  expect(new URL(page.url()).pathname).toBe('/tree.js/plants/oak/');
});

test('without 3D the button opens the Species, Style and Seed from the URL', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'gpu', { get: () => undefined });
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      return type === 'webgl2' || type === 'webgl' || type === 'webgpu' ? null : getContext.call(this, type as '2d', ...(rest as []));
    } as typeof getContext;
  });
  await open(page, 'plants/birch/?style=whimsical&seed=7&growth=0.25');
  await page.waitForFunction(() => window.treeSite?.viewer?.status === 'unsupported');
  // The Tree Editor cannot draw here either, so check the page it was asked for.
  const request = page.waitForRequest((request) => new URL(request.url()).pathname === '/tree.js/editor/');
  await page.getByRole('link', { name: 'Open in Editor' }).click();
  expect(new URL((await request).url()).search).toBe('?start=birch/whimsical&seed=7&growth=0.25&season=0.37');
});

test('a Catalogue card opens its Species in the Tree Editor in the current Style', async ({ page }) => {
  await open(page, 'plants/?style=painterly');
  await page.waitForFunction(() => window.treeSite?.status === 'ready');
  await page.getByRole('combobox', { name: 'Style' }).selectOption('low-poly');
  const shortcut = page.getByRole('link', { name: 'Open in Editor: White Oak' });
  await expect(shortcut).toBeVisible();
  await shortcut.click();
  expect(await editorState(page)).toEqual({ source: 'white-oak/low-poly', species: 'white-oak', seed: 1, growth: 1, season: 0.37 });
});
