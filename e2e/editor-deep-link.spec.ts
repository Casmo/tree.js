import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { requireBuild, serveStatic } from './static-site';
import type { TreeEditorState } from './editor-state';
import { slow } from './slow';

// A deep link (`?start=`, e.g. from a Species Page) never silently replaces edited work: the Tree
// Editor asks first. Each test has a fresh browser context, so the autosave starts empty.

async function editorState(page: Page) {
  await page.waitForFunction(() => window.treeEditor?.store !== undefined, null, { timeout: slow(30_000) });
  return page.evaluate(() => window.treeEditor.store!.state as TreeEditorState);
}

/** Leaves edited work in the autosave: a Pine whose trunk was lengthened. */
async function editSomething(page: Page) {
  await page.goto('/editor/?start=pine/low-poly&seed=2');
  await editorState(page);
  await page.getByLabel('Trunk length').fill('4.2');
  await page.getByLabel('Trunk length').press('Enter');
  expect((await editorState(page)).definition.tree.trunk.length).toBe(4.2);
}

const DEEP_LINK = '/editor/?start=oak/realistic&seed=5&growth=0.5&season=0.6';

test('a deep link over an unedited autosave loads directly, with no prompt', async ({ page }) => {
  await page.goto('/editor/?start=pine/low-poly&seed=2');
  await editorState(page);
  await page.goto(DEEP_LINK);
  const state = await editorState(page);
  expect(state).toMatchObject({ source: 'oak/realistic', seed: 5, growth: 0.5, season: 0.6 });
  expect(state.definition.species).toBe('oak');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('a deep link over edited work asks first; Replace loads the deep link', async ({ page }) => {
  await editSomething(page);
  await page.goto(DEEP_LINK);
  const dialog = page.getByRole('dialog', { name: 'Replace your current work with Oak / Realistic?' });
  await expect(dialog).toBeVisible();
  expect(await page.evaluate(() => window.treeEditor.store)).toBeUndefined(); // nothing loaded yet

  // Keyboard: "Keep my work" has focus, Shift+Tab reaches Replace, Enter picks it.
  await expect(dialog.getByRole('button', { name: 'Keep my work' })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(dialog.getByRole('button', { name: 'Replace' })).toBeFocused();
  await page.keyboard.press('Enter');

  await expect(dialog).toHaveCount(0);
  const state = await editorState(page);
  expect(state).toMatchObject({ source: 'oak/realistic', seed: 5, growth: 0.5, season: 0.6 });
  expect(state.definition.species).toBe('oak');
  expect(new URL(page.url()).search).toBe('');
});

test('Keep my work restores the autosave and drops the deep link from the URL', async ({ page }) => {
  await editSomething(page);
  await page.goto(`${DEEP_LINK}&backend=webgl`);
  const dialog = page.getByRole('dialog', { name: 'Replace your current work with Oak / Realistic?' });
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Enter'); // the focused "Keep my work"

  await expect(dialog).toHaveCount(0);
  const state = await editorState(page);
  expect(state).toMatchObject({ source: 'pine/low-poly', seed: 2 });
  expect(state.definition.species).toBe('pine');
  expect(state.definition.tree.trunk.length).toBe(4.2);
  expect(new URL(page.url()).search).toBe('?backend=webgl');

  // A reload continues the kept work without asking again.
  await page.reload();
  expect((await editorState(page)).definition.tree.trunk.length).toBe(4.2);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('Escape keeps the work', async ({ page }) => {
  await editSomething(page);
  await page.goto(DEEP_LINK);
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  expect((await editorState(page)).definition.tree.trunk.length).toBe(4.2);
});

test('"Back to plants" leads to the Catalogue under the Pages sub-path', async ({ page }) => {
  const dist = resolve(import.meta.dirname, '../site/dist');
  requireBuild(resolve(dist, 'editor/index.html'), 'npm run build:pages');
  const SITE = 'https://example.test/tree.js/';
  await serveStatic(page, { [SITE]: dist });
  await page.goto(`${SITE}editor/`);
  await page.getByRole('link', { name: 'Back to plants' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Plants');
  // The Catalogue writes its Style to the URL (?style=), so only the path is checked.
  expect(page.url().split('?')[0]).toBe(`${SITE}plants/`);
});
