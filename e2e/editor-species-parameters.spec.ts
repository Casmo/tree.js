// Tree Editor controls for the Species parameters (#39): Stems, Leaf/Bark Type, Crown Shape curves
// with one-click shapes, Fruit with its Season tracks, and Roots. Every edit regenerates the preview and is undoable.
import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { validateBytes } from 'gltf-validator';
import { DEFAULT_FRUIT, DEFAULT_ROOTS, parseDefinition, type TreeDefinition } from '../src/index';
import { slow } from './slow';

async function waitForEditor(page: Page) {
  await page.waitForFunction(() => window.treeEditor?.status !== 'loading', null, { timeout: slow(30_000) });
  await page.evaluate(() => new Promise(requestAnimationFrame));
  await page.waitForFunction(() => window.treeEditor?.status !== 'loading', null, { timeout: slow(30_000) });
  return page.evaluate(() => {
    const { status, error, store, preview } = window.treeEditor;
    return {
      status,
      error,
      definition: store!.state.definition as TreeDefinition,
      plantId: preview?.branching?.id,
      fruitVertices: preview?.branching?.fruit.geometry.getAttribute('position')?.count ?? 0,
      woodVertices: preview?.branching?.wood.geometry.getAttribute('position')?.count ?? 0,
    };
  });
}

const byId = (page: Page, id: string) => page.locator(`[id="${id}"]`);

/** Undoes every step (quick edits of the same parameter merge into one). */
async function undoAll(page: Page): Promise<void> {
  const undo = page.getByRole('button', { name: 'Undo' });
  while (await undo.isEnabled()) await undo.click();
}

async function fill(page: Page, id: string, value: string): Promise<void> {
  await byId(page, id).fill(value);
  await byId(page, id).press('Enter');
}

test('Stems, Stem spread, trunk gravity, Leaf Type and Bark Type edit the Definition and undo', async ({ page }) => {
  await page.goto('/editor/?start=low-poly/broadleaf&seed=1');
  const initial = await waitForEditor(page);
  expect(initial.definition.tree.trunk).not.toHaveProperty('stems');
  // Absent optional fields show what they mean.
  await expect(byId(page, 'tree.trunk.stems')).toHaveValue('1');
  await expect(byId(page, 'tree.trunk.spread')).toHaveValue('0');
  await expect(byId(page, 'leaves.type')).toHaveValue('');

  await fill(page, 'tree.trunk.stems', '3');
  await fill(page, 'tree.trunk.spread', '25');
  await fill(page, 'tree.trunk.gravity', '-0.4');
  await byId(page, 'leaves.type').selectOption('lobed');
  await byId(page, 'materials.bark.type').selectOption('papery');
  const edited = await waitForEditor(page);
  expect(edited.error).toBeUndefined();
  expect(edited.definition.tree.trunk).toMatchObject({ stems: 3, spread: 25, gravity: -0.4 });
  expect(edited.definition.leaves.type).toBe('lobed');
  expect(edited.definition.materials.bark.type).toBe('papery');
  expect(edited.plantId).not.toBe(initial.plantId);

  // "not set" removes an optional choice again.
  await byId(page, 'leaves.type').selectOption('');
  expect((await waitForEditor(page)).definition.leaves).not.toHaveProperty('type');

  await undoAll(page);
  expect((await waitForEditor(page)).definition).toEqual(initial.definition);
  await expect(byId(page, 'tree.trunk.stems')).toHaveValue('1');
  await expect(byId(page, 'materials.bark.type')).toHaveValue('');
});

test('the Root Flare slider widens the trunk into the ground, exports in the JSON and undoes', async ({ page }) => {
  await page.goto('/editor/?start=low-poly/broadleaf&seed=1');
  const initial = await waitForEditor(page);
  expect(initial.definition.tree.trunk).not.toHaveProperty('flare');
  // Absent, the flare shows what it means: none.
  await expect(byId(page, 'tree.trunk.flare')).toHaveValue('0');

  const slider = page.locator('.control.slider', { has: byId(page, 'tree.trunk.flare') }).locator('input[type="range"]');
  await slider.fill('0.6');
  await expect.poll(async () => (await waitForEditor(page)).definition.tree.trunk.flare).toBe(0.6);
  const flared = await waitForEditor(page);
  expect(flared.error).toBeUndefined();
  await expect(byId(page, 'tree.trunk.flare')).toHaveValue('0.6');
  // The low-poly Style puts 2 extra rings in the flare: the trunk's wood gains 2 rings of (sides + 1) vertices.
  expect(flared.woodVertices - initial.woodVertices).toBe(2 * (initial.definition.tree.trunk.sides + 1));
  expect(flared.plantId).not.toBe(initial.plantId);

  const jsonDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export JSON' }).click();
  const exported = parseDefinition(await readFile((await (await jsonDownload).path())!, 'utf8')) as TreeDefinition;
  expect(exported.tree.trunk.flare).toBe(0.6);

  await undoAll(page);
  expect((await waitForEditor(page)).definition).toEqual(initial.definition);
  await expect(byId(page, 'tree.trunk.flare')).toHaveValue('0');
});

test('one-click Crown Shapes write curves the editor shows and lets you fine-tune', async ({ page }) => {
  await page.goto('/editor/?start=low-poly/broadleaf&seed=1');
  const initial = await waitForEditor(page);
  expect(initial.definition.tree.branches[0]).not.toHaveProperty('lengthProfile');
  await expect(page.getByRole('button', { name: 'Flat Length curve, level 1' })).toBeDisabled();

  await page.getByRole('button', { name: 'Vase crown, level 1' }).click();
  const vase = await waitForEditor(page);
  const curves = vase.definition.tree.branches[0]!;
  expect(curves.lengthProfile!.length).toBeGreaterThan(1);
  expect(curves.angleProfile!.length).toBeGreaterThan(1);
  expect(vase.plantId).not.toBe(initial.plantId);
  // The curve editors show the keys.
  await expect(byId(page, 'tree.branches.0.lengthProfile.0.t')).toHaveValue(String(curves.lengthProfile![0]!.t));
  await expect(byId(page, 'tree.branches.0.angleProfile.1.value')).toHaveValue(String(curves.angleProfile![1]!.value));

  // Fine-tune: change a value, add a keyframe, remove it.
  await fill(page, 'tree.branches.0.lengthProfile.1.value', '1.4');
  expect((await waitForEditor(page)).definition.tree.branches[0]!.lengthProfile![1]!.value).toBe(1.4);
  await page.getByRole('button', { name: 'Add Length curve, level 1 keyframe' }).click();
  const added = (await waitForEditor(page)).definition.tree.branches[0]!.lengthProfile!;
  expect(added).toHaveLength(curves.lengthProfile!.length + 1);
  await page.getByRole('button', { name: `Remove Length curve, level 1 key ${added.length}` }).click();
  expect((await waitForEditor(page)).definition.tree.branches[0]!.lengthProfile).toHaveLength(curves.lengthProfile!.length);

  // A shape replaces both curves (the cone has flat angles); Flat removes a curve.
  await page.getByRole('button', { name: 'Cone crown, level 1' }).click();
  const cone = (await waitForEditor(page)).definition.tree.branches[0]!;
  expect(cone).not.toHaveProperty('angleProfile');
  await expect(byId(page, 'tree.branches.0.angleProfile.0.value')).toHaveValue('1');
  await page.getByRole('button', { name: 'Flat Length curve, level 1' }).click();
  expect((await waitForEditor(page)).definition.tree.branches[0]).not.toHaveProperty('lengthProfile');

  // Editing an absent (flat) curve writes it.
  await fill(page, 'tree.branches.1.angleProfile.0.value', '0.5');
  expect((await waitForEditor(page)).definition.tree.branches[1]!.angleProfile).toEqual([{ t: 0, value: 0.5 }]);

  // Undo all the way back.
  await undoAll(page);
  expect((await waitForEditor(page)).definition).toEqual(initial.definition);
});

test('Fruit can be added, tuned with its Season tracks, removed, and exports', async ({ page }) => {
  await page.goto('/editor/?start=low-poly/broadleaf&seed=1&season=0.7');
  const initial = await waitForEditor(page);
  expect(initial.fruitVertices).toBe(0);
  await expect(byId(page, 'track-fruit')).toBeHidden();

  await page.getByRole('button', { name: 'Add Fruit', exact: true }).click();
  const added = await waitForEditor(page);
  expect(added.definition.fruit).toEqual(DEFAULT_FRUIT);
  expect(added.fruitVertices).toBeGreaterThan(0);
  await expect(byId(page, 'track-fruit')).toBeVisible();
  // Absent Season tracks show their defaults.
  await expect(byId(page, 'season.fruitColor.0.value')).toHaveValue('#b8322a');

  await byId(page, 'fruit.type').selectOption('pear');
  await fill(page, 'fruit.count', '4');
  await fill(page, 'fruit.size', '0.2');
  await fill(page, 'fruit.sizeVariation', '0.1');
  await fill(page, 'fruit.hang', '0.9');
  const tuned = await waitForEditor(page);
  expect(tuned.definition.fruit).toEqual({ type: 'pear', count: 4, size: 0.2, sizeVariation: 0.1, hang: 0.9 });
  expect(tuned.plantId).not.toBe(added.plantId);

  // Fruit amount and colour tracks: the first edit writes the track.
  await byId(page, 'season.fruitColor.0.value').fill('#ddaa22');
  await page.getByRole('button', { name: 'Add Fruit amount keyframe' }).click();
  await fill(page, 'season.fruit.0.value', '0');
  const seasoned = await waitForEditor(page);
  expect(seasoned.definition.season.fruitColor).toEqual([{ t: 0, value: '#ddaa22' }]);
  expect(seasoned.definition.season.fruit).toEqual([{ t: 0, value: 0 }, { t: 0.7, value: 1 }]);

  // Export JSON keeps it all.
  const jsonDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export JSON' }).click();
  const exported = parseDefinition(await readFile((await (await jsonDownload).path())!, 'utf8')) as TreeDefinition;
  expect(exported.fruit).toEqual(tuned.definition.fruit);
  expect(exported.season.fruit).toEqual(seasoned.definition.season.fruit);

  // Export glTF makes a valid Baked Tree with the Fruit.
  const glbDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export glTF' }).click();
  const glb = await readFile((await (await glbDownload).path())!);
  const report = await validateBytes(new Uint8Array(glb));
  expect(report.issues.numErrors, JSON.stringify(report.issues.messages.slice(0, 5))).toBe(0);
  // The JSON chunk of the .glb: the Fruit is a mesh of the Baked Tree.
  const gltf = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString('utf8'));
  expect(gltf.nodes.filter((n: { mesh?: number }) => n.mesh !== undefined).map((n: { name: string }) => n.name)).toContain('fruit');

  await page.getByRole('button', { name: 'Remove Fruit', exact: true }).click();
  const removed = await waitForEditor(page);
  expect(removed.definition).not.toHaveProperty('fruit');
  expect(removed.fruitVertices).toBe(0);
  await expect(byId(page, 'track-fruit')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Add Fruit', exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Undo' }).click();
  expect((await waitForEditor(page)).definition.fruit).toEqual(tuned.definition.fruit);
  await expect(byId(page, 'fruit.type')).toHaveValue('pear');
});

test('Roots can be added right after the Trunk panel, tuned, removed, and export', async ({ page }) => {
  await page.goto('/editor/?start=low-poly/broadleaf&seed=1');
  const initial = await waitForEditor(page);
  expect(initial.definition).not.toHaveProperty('roots');
  const panelIds = await page.locator('section[id^="panel-"]:not([hidden])').evaluateAll((sections) => sections.map((section) => section.id));
  expect(panelIds[panelIds.indexOf('panel-trunk') + 1]).toBe('panel-roots');

  await page.getByRole('button', { name: 'Add Roots', exact: true }).click();
  const added = await waitForEditor(page);
  expect(added.definition.tree.roots).toEqual(DEFAULT_ROOTS);
  expect(added.woodVertices).toBeGreaterThan(initial.woodVertices);
  // The Style's detail is not offered.
  await expect(byId(page, 'tree.roots.sides')).toHaveCount(0);

  await fill(page, 'tree.roots.count', '7');
  await fill(page, 'tree.roots.length', '0.3');
  await fill(page, 'tree.roots.lengthVariation', '0.1');
  await fill(page, 'tree.roots.radius', '0.4');
  await fill(page, 'tree.roots.angle', '20');
  await fill(page, 'tree.roots.bend', '0.5');
  const tuned = await waitForEditor(page);
  expect(tuned.error).toBeUndefined();
  expect(tuned.definition.tree.roots).toEqual({ count: 7, length: 0.3, lengthVariation: 0.1, radius: 0.4, angle: 20, bend: 0.5 });
  expect(tuned.woodVertices).toBeGreaterThan(added.woodVertices);

  const jsonDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export JSON' }).click();
  const exported = parseDefinition(await readFile((await (await jsonDownload).path())!, 'utf8')) as TreeDefinition;
  expect(exported.tree.roots).toEqual(tuned.definition.tree.roots);

  await page.getByRole('button', { name: 'Remove Roots', exact: true }).click();
  const removed = await waitForEditor(page);
  expect(removed.definition).not.toHaveProperty('roots');
  expect(removed.woodVertices).toBe(initial.woodVertices);
  await expect(page.getByRole('button', { name: 'Add Roots', exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Undo' }).click();
  expect((await waitForEditor(page)).definition.tree.roots).toEqual(tuned.definition.tree.roots);
});
