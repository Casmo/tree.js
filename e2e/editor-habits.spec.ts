// The Tree Editor designs every Habit (ADR 0038, #229): the Start picker grouped by Habit, a Shrub started
// from a Species and edited in the Stems and Flowers panels (only the panels a Habit has are shown), saved as
// `<name>.plant.json` at Schema Version 4; an older `.tree.json` opens and migrates; the autosave wrapper v2
// is checked (v1 migrates, an unknown wrapper is kept and the editor starts fresh with a notice).
import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { createPlant, CURRENT_SCHEMA_VERSION, parseDefinition } from '../src/index';
import type { EditorState } from '../editor/src/store';
import { slow } from './slow';

/** Waits until the preview has drawn the latest change, then returns the editor's state. */
async function waitForEditor(page: Page) {
  await page.waitForFunction(() => window.treeEditor?.status !== 'loading', null, { timeout: slow(30_000) });
  await page.evaluate(() => new Promise(requestAnimationFrame));
  await page.waitForFunction(() => window.treeEditor?.status !== 'loading', null, { timeout: slow(30_000) });
  return page.evaluate(() => {
    const { status, error, store, preview } = window.treeEditor;
    return {
      status,
      error,
      state: store?.state as EditorState | undefined,
      flowerVertices: preview?.branching?.flowers.geometry.getAttribute('position')?.count ?? 0,
    };
  });
}

const definitionOf = async (page: Page) => (await waitForEditor(page)).state!.definition;

/** The Stems of the Shrub being designed. */
async function stemsOf(page: Page) {
  const definition = await definitionOf(page);
  if (definition.habit !== 'shrub') throw new Error(`not a Shrub: ${definition.habit}`);
  return definition.shrub.stems;
}

/** Types a value into a labelled number field and commits it. */
async function setNumber(page: Page, label: string, value: number) {
  const input = page.getByLabel(label, { exact: true });
  await input.fill(String(value));
  await input.press('Enter');
}

test('the Start picker groups Species by Habit; a Shrub is started, edited in Stems and Flowers, and saved as .plant.json', async ({ page }) => {
  await page.goto('/editor/?seed=2');
  await waitForEditor(page);
  const species = page.getByLabel('Species', { exact: true });
  const groups = await species.locator('optgroup').evaluateAll((elements) => elements.map((element) => (element as HTMLOptGroupElement).label));
  expect(groups).toEqual(['Trees: Generic', 'Trees: Broadleaf', 'Trees: Conifer', 'Climbers', 'Shrubs']);
  await expect(species.locator('optgroup[label="Shrubs"] option')).toHaveText(['Boxwood', 'Elderberry', 'Forsythia', 'Hazel', 'Hydrangea', 'Lavender', 'Lilac', 'Red Osier Dogwood', 'Rhododendron', 'Rugosa Rose']);

  // A Tree shows Trunk and Roots, no Stems.
  await expect(page.locator('#panel-trunk')).toBeVisible();
  await expect(page.locator('#panel-roots')).toBeVisible();
  await expect(page.locator('#panel-stems')).toBeHidden();

  // The default start is unedited, so a start of another Habit replaces it without asking.
  await species.selectOption('rugosa-rose');
  await expect.poll(async () => (await waitForEditor(page)).state?.source).toBe('rugosa-rose/low-poly');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  // A Style switch re-styles the Shrub, keeping its shape.
  await page.getByLabel('Style', { exact: true }).selectOption('realistic');
  await expect.poll(async () => (await waitForEditor(page)).state?.source).toBe('rugosa-rose/realistic');
  const started = await waitForEditor(page);
  expect(started.status).toBe('rendered');
  expect(started.state?.definition).toMatchObject({ habit: 'shrub', species: 'rugosa-rose', flowers: { type: 'cup' } });

  // Only a Shrub's panels: Stems in the place of Trunk and Roots; branch levels hang on the Stems.
  await expect(page.locator('#panel-stems')).toBeVisible();
  await expect(page.locator('#panel-trunk')).toBeHidden();
  await expect(page.locator('#panel-roots')).toBeHidden();
  await expect(page.locator('#panel-branches legend').first()).toContainText('Level 1 (from the Stems)');

  // Stems: Fan and the Stem count range.
  await setNumber(page, 'Fan', 70);
  await setNumber(page, 'Most Stems', 20);
  await expect.poll(async () => (await stemsOf(page)).fan).toBe(70);
  expect((await stemsOf(page)).count[1]).toBe(20);

  // The clump outline: a keyframe on the Stem length curve.
  await page.getByRole('button', { name: 'Add Stem length curve keyframe' }).click();
  await expect.poll(async () => (await stemsOf(page)).lengthProfile?.length ?? 0).toBeGreaterThan(0);

  // Flowers: size, Flowering Growth and a further Flower Palette; the flower tracks are in the Season Profile.
  await page.getByLabel('Season', { exact: true }).fill('0.45');
  await page.getByLabel('Season', { exact: true }).press('Enter');
  await setNumber(page, 'Flower size', 0.12);
  await setNumber(page, 'Flowering Growth', 0.3);
  const palettes = ((await definitionOf(page)).flowers?.palettes ?? []).length;
  await page.getByRole('button', { name: 'Add Flower Palette', exact: true }).click();
  await expect.poll(async () => (await definitionOf(page)).flowers?.palettes?.length).toBe(palettes + 1);
  await expect(page.locator('#track-flowers')).toBeVisible();
  await expect(page.locator('#track-flowerColor')).toBeVisible();
  await page.getByRole('button', { name: 'Add Flower amount keyframe' }).click();
  await expect.poll(async () => (await definitionOf(page)).season.flowers?.length ?? 0).toBeGreaterThan(0);
  const edited = await waitForEditor(page);
  expect(edited.status).toBe('rendered');
  expect(edited.state?.definition.flowers).toMatchObject({ size: 0.12, floweringGrowth: 0.3 });
  expect(edited.flowerVertices).toBeGreaterThan(0);

  // Copy code: a Shrub is grown with createPlant.
  await expect(page.locator('#export-code')).toHaveValue(/const plant = createPlant\(definition, \{ seed: 2, growth: 1, season: 0\.45 \}\);/);

  // Save: <name>.plant.json at Schema Version 4, which the library grows back.
  await page.getByLabel('Name').fill('My rose');
  await page.getByLabel('Name').press('Enter');
  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export JSON' }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toBe('my-rose.plant.json');
  const json = await readFile((await download.path())!, 'utf8');
  expect(JSON.parse(json)).toMatchObject({ schemaVersion: CURRENT_SCHEMA_VERSION, habit: 'shrub', name: 'My rose', shrub: { stems: { fan: 70 } } });
  const saved = parseDefinition(json);
  expect(saved).toEqual((await waitForEditor(page)).state?.definition);
  const plant = createPlant(saved, { seed: 2 });
  expect(plant.wood.geometry.getAttribute('position').count).toBeGreaterThan(0);
  plant.dispose();

  // Reload: the autosave brings the Shrub back with its panels.
  await page.reload();
  expect((await waitForEditor(page)).state?.definition).toEqual(saved);
  await expect(page.locator('#panel-stems')).toBeVisible();
  await expect(page.locator('#panel-trunk')).toBeHidden();
});

test('a start of another Habit over edited work asks first; Keep my work keeps the design', async ({ page }) => {
  await page.goto('/editor/?start=oak/low-poly&seed=1');
  await waitForEditor(page);
  await setNumber(page, 'Trunk length', 7.5);
  await expect.poll(async () => ((await definitionOf(page)) as { tree: { trunk: { length: number } } }).tree.trunk.length).toBe(7.5);

  await page.getByLabel('Species', { exact: true }).selectOption('hydrangea');
  const dialog = page.getByRole('dialog', { name: 'Replace your current work with Hydrangea / Low-poly?' });
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Enter'); // the focused "Keep my work"
  await expect(dialog).toHaveCount(0);
  const kept = await waitForEditor(page);
  expect(kept.state).toMatchObject({ source: 'oak/low-poly', definition: { habit: 'tree', tree: { trunk: { length: 7.5 } } } });
  await expect(page.getByLabel('Species', { exact: true })).toHaveValue('oak');

  await page.getByLabel('Species', { exact: true }).selectOption('hydrangea');
  await dialog.getByRole('button', { name: 'Replace' }).click();
  await expect.poll(async () => (await waitForEditor(page)).state?.source).toBe('hydrangea/low-poly');
  expect((await definitionOf(page)).habit).toBe('shrub');
});

test('opens an older .tree.json (v3), migrated to Schema Version 4', async ({ page }) => {
  await page.goto('/editor/?seed=1');
  await waitForEditor(page);
  const v3 = await readFile(new URL('../test/fixtures/definition-v3.json', import.meta.url));
  await page.locator('#import-json').setInputFiles({ name: 'old-oak.tree.json', mimeType: 'application/json', buffer: v3 });
  await expect.poll(async () => (await waitForEditor(page)).state?.source).toBe('old-oak.tree.json');
  const { status, state } = await waitForEditor(page);
  expect(status).toBe('rendered');
  expect(state?.definition).toEqual(parseDefinition(v3.toString('utf8')));
  expect(state?.definition).toMatchObject({ schemaVersion: CURRENT_SCHEMA_VERSION, habit: 'tree' });
});

test('a version 1 autosave migrates', async ({ page }) => {
  const v3 = { schemaVersion: 3, name: 'Saved oak', trunk: { length: 5.5 } };
  await page.addInitScript((saved) => {
    if (!localStorage.getItem('tree-editor:autosave')) localStorage.setItem('tree-editor:autosave', saved);
  }, JSON.stringify({ version: 1, state: { definition: v3, seed: 4, growth: 0.8, season: 0.3, source: 'saved-oak.tree.json' } }));
  await page.goto('/editor/');
  const { status, state } = await waitForEditor(page);
  expect(status).toBe('rendered');
  expect(state).toMatchObject({ seed: 4, growth: 0.8, season: 0.3, source: 'saved-oak.tree.json' });
  expect(state?.definition).toMatchObject({ schemaVersion: CURRENT_SCHEMA_VERSION, habit: 'tree', name: 'Saved oak', tree: { trunk: { length: 5.5 } } });
  expect(JSON.parse((await page.evaluate(() => localStorage.getItem('tree-editor:autosave')))!).version).toBe(2);
});

test('an unknown autosave wrapper is kept, and the editor starts fresh with a notice', async ({ page }) => {
  const newer = JSON.stringify({ version: 3, state: { definition: { schemaVersion: 5 } }, host: { kind: 'wall' } });
  await page.addInitScript((saved) => {
    if (!sessionStorage.getItem('seeded')) {
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('tree-editor:autosave', saved);
    }
  }, newer);
  await page.goto('/editor/');
  const { status, state } = await waitForEditor(page);
  expect(status).toBe('rendered');
  expect(state?.source).toBe('broadleaf/low-poly');
  await expect(page.locator('#status')).toContainText('could not be read');
  await expect(page.locator('#status')).toContainText('tree-editor:autosave:kept');
  expect(await page.evaluate(() => localStorage.getItem('tree-editor:autosave:kept'))).toBe(newer);
  expect(JSON.parse((await page.evaluate(() => localStorage.getItem('tree-editor:autosave')))!).version).toBe(2);
});
