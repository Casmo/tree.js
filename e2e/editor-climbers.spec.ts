// The Tree Editor designs Climbers on a Preview Host (ADR 0038, #230): Common Ivy grows over the Wall, Trellis,
// Tree, None and an own glTF and re-grows on each; a Climber field edit shows the "routing…" badge until the
// fresh Climber is in; the Twining fields show for Twiners only; the saved `.plant.json` holds no Host or runtime
// option, while the exported code has a host snippet. The session survives a reload.
import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { parseDefinition } from '../src/index';
import type { EditorState } from '../editor/src/store';
import { slow } from './slow';

/** Waits until the preview shows the latest state (no Host loading, no Climber routing, no Re-route playing). */
async function waitForEditor(page: Page) {
  const settled = () => window.treeEditor?.status !== 'loading' && window.treeEditor?.preview?.routing !== true;
  await page.waitForFunction(settled, null, { timeout: slow(60_000) });
  await page.evaluate(() => new Promise(requestAnimationFrame));
  await page.waitForFunction(settled, null, { timeout: slow(60_000) });
  return page.evaluate(() => {
    const { status, error, store, preview } = window.treeEditor;
    const plant = preview?.plant;
    const skeleton = plant?.data.skeleton as { groundCover?: boolean; strands?: { nodes: { position: number[] }[] }[] } | undefined;
    const nodes = skeleton?.strands?.flatMap((strand) => strand.nodes) ?? [];
    return {
      status,
      error,
      state: store?.state as EditorState | undefined,
      host: preview?.host?.kind ?? null,
      hostKind: (plant as { hostKind?: string } | null | undefined)?.hostKind,
      uuid: plant?.uuid,
      groundCover: skeleton?.groundCover,
      // What the Climber looks like: every Strand node's position, summed.
      shape: nodes.reduce((sum, node) => sum + node.position[0]! * 3 + node.position[1]! * 5 + node.position[2]! * 7, 0).toFixed(3),
      top: Math.max(...nodes.map((node) => node.position[1]!)),
    };
  });
}

/** A self-contained glTF: a 3 x 2 m wall face 10 cm behind the Rooting Point, with an `attach_top` empty. */
function wallGltf(): Buffer {
  const positions = new Float32Array([-1.5, 0, -0.1, 1.5, 0, -0.1, 1.5, 2, -0.1, -1.5, 2, -0.1]);
  const indices = new Uint16Array([0, 1, 2, 0, 2, 3]);
  const bytes = Buffer.concat([Buffer.from(positions.buffer), Buffer.from(indices.buffer)]);
  const gltf = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0, 1] }],
    nodes: [{ name: 'my wall', mesh: 0 }, { name: 'attach_top', translation: [0.4, 2, -0.1] }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }],
    buffers: [{ byteLength: bytes.length, uri: `data:application/octet-stream;base64,${bytes.toString('base64')}` }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: 48 },
      { buffer: 0, byteOffset: 48, byteLength: 12 },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 4, type: 'VEC3', min: [-1.5, 0, -0.1], max: [1.5, 2, -0.1] },
      { bufferView: 1, componentType: 5123, count: 6, type: 'SCALAR' },
    ],
  };
  return Buffer.from(JSON.stringify(gltf));
}

test('Common Ivy re-grows on each Preview Host: Wall, Trellis, Tree, None and an own glTF', async ({ page }) => {
  test.setTimeout(slow(180_000));
  await page.goto('/editor/?start=common-ivy/low-poly&seed=1');
  const wall = await waitForEditor(page);
  expect(wall.status).toBe('rendered');
  expect(wall).toMatchObject({ host: 'wall', hostKind: 'objects', groundCover: false });
  expect(wall.state?.definition.habit).toBe('climber');
  await expect(page.locator('#panel-climber')).toBeVisible();
  await expect(page.locator('#panel-trunk')).toBeHidden();
  await expect(page.locator('#panel-branches')).toBeHidden();
  // Up the Wall's face.
  expect(wall.top).toBeGreaterThan(1);

  const hostPicker = page.getByLabel('Preview Host', { exact: true });
  const seen = [wall.shape];
  /** Switches the Preview Host and returns what the preview shows once the Climber has re-grown. */
  const switchTo = async (kind: string) => {
    await hostPicker.selectOption(kind);
    await expect.poll(async () => (await waitForEditor(page)).host, { timeout: slow(60_000) }).toBe(kind);
    const shown = await waitForEditor(page);
    expect(shown.status).toBe('rendered');
    expect(shown.state?.previewHost).toBe(kind);
    expect(seen).not.toContain(shown.shape); // re-grown: a new shape on each Host
    seen.push(shown.shape);
    return shown;
  };

  // The Trellis: a real Re-route of the same Climber.
  const trellis = await switchTo('trellis');
  expect(trellis).toMatchObject({ uuid: wall.uuid, hostKind: 'objects', groundCover: false });
  // The Tree (a Catalogue Oak): a fresh Climber that Rides it, with Follow Host Season.
  await expect(page.getByLabel('Follow Host Season')).toBeHidden();
  const tree = await switchTo('tree');
  expect(tree.uuid).not.toBe(wall.uuid);
  expect(tree).toMatchObject({ hostKind: 'tree', groundCover: false });
  await expect(page.getByLabel('Follow Host Season')).toBeChecked();
  // None: ground cover.
  const none = await switchTo('none');
  expect(none).toMatchObject({ hostKind: 'none', groundCover: true });
  expect(none.top).toBeLessThan(0.3);
  // An own glTF, kept in IndexedDB, with its attach_* empty as an Attachment Point.
  await page.locator('#preview-host-file').setInputFiles({ name: 'my-wall.gltf', mimeType: 'model/gltf+json', buffer: wallGltf() });
  await expect.poll(async () => (await waitForEditor(page)).host, { timeout: slow(60_000) }).toBe('gltf');
  const own = await waitForEditor(page);
  expect(own).toMatchObject({ hostKind: 'objects', groundCover: false });
  expect(seen).not.toContain(own.shape);
  expect(await page.evaluate(() => window.treeEditor.preview!.host!.host!.points!.map((point) => point.name))).toEqual(['top']);

  // A reload keeps the own glTF Preview Host (autosave + IndexedDB).
  await page.reload();
  const reloaded = await waitForEditor(page);
  expect(reloaded).toMatchObject({ host: 'gltf', shape: own.shape });
  await expect(hostPicker).toHaveValue('gltf');
});

test('an own glTF Preview Host that is gone falls back to the Wall', async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    const definition = { schemaVersion: 4, habit: 'climber', name: 'Ivy', climber: {} };
    localStorage.setItem('tree-editor:autosave', JSON.stringify({ version: 2, state: { definition, seed: 1, source: 'ivy.plant.json', previewHost: 'gltf' } }));
  });
  await page.goto('/editor/');
  await expect.poll(async () => (await waitForEditor(page)).host, { timeout: slow(60_000) }).toBe('wall');
  expect((await waitForEditor(page)).state?.previewHost).toBe('wall');
  await expect(page.locator('#status')).toContainText('the Wall stands in');
});

test('a Climber field edit shows "routing…" with the old Climber on show, then the fresh one', async ({ page }) => {
  const warnings: string[] = [];
  page.on('console', (message) => void (message.type() === 'warning' && warnings.push(message.text())));
  await page.goto('/editor/?start=common-ivy/low-poly&seed=1');
  const before = await waitForEditor(page);
  // The edit is debounced, then routed in the Worker: the badge shows over the old Climber meanwhile.
  const badge = page.locator('#routing-badge');
  await expect(badge).toBeHidden();
  const density = page.getByLabel('Density', { exact: true });
  await density.fill('0.2');
  await density.press('Enter');
  await expect(badge).toBeVisible();
  await expect(badge).toHaveText('routing…');
  // The old Climber stays on show meanwhile.
  expect(await page.evaluate(() => window.treeEditor.preview!.plant!.uuid)).toBe(before.uuid);
  await expect(badge).toBeHidden({ timeout: slow(60_000) });
  const after = await waitForEditor(page);
  expect(after.state?.definition).toMatchObject({ climber: { density: 0.2 } });
  expect(after.uuid).not.toBe(before.uuid);
  expect(after.shape).not.toBe(before.shape);
  // Routed in the Re-route Worker, not the main-thread fallback.
  expect(warnings.filter((text) => text.includes('Worker'))).toEqual([]);
  // A Definition edit is not a Host change: Climber Mode and the Reach limit are runtime options.
  await page.getByLabel('Climber Mode').selectOption('trail');
  await page.getByLabel('Reach limit').fill('1.5');
  await page.getByLabel('Reach limit').press('Enter');
  await expect.poll(async () => (await waitForEditor(page)).state).toMatchObject({ climberMode: 'trail', reach: 1.5 });
  const limited = await waitForEditor(page);
  expect(limited.shape).not.toBe(after.shape);
  expect(limited.state?.definition).toEqual(after.state?.definition);
});

test('the Twining fields show for Twiners only', async ({ page }) => {
  await page.goto('/editor/?start=common-ivy/low-poly&seed=1');
  await waitForEditor(page);
  const twining = page.locator('#climber-twining');
  await expect(twining).toBeHidden();
  await page.getByLabel('How it climbs').selectOption('twine');
  await expect(twining).toBeVisible();
  await expect.poll(async () => (await waitForEditor(page)).state?.definition).toMatchObject({ climber: { climbs: 'twine', twining: { type: 'stem' } } });
  await page.getByLabel('Twining Type').selectOption('leafStalk');
  await expect.poll(async () => (await waitForEditor(page)).state?.definition).toMatchObject({ climber: { twining: { type: 'leafStalk' } } });
  await page.getByLabel('How it climbs').selectOption('scramble');
  await expect(twining).toBeHidden();
  const scrambler = (await waitForEditor(page)).state!.definition;
  expect(scrambler).toMatchObject({ climber: { climbs: 'scramble' } });
  expect((scrambler as { climber: { twining?: unknown } }).climber.twining).toBeUndefined();
});

test('the saved .plant.json holds no Host or runtime option; the code has a host snippet, Climber Mode and Reach limit', async ({ page }) => {
  await page.goto('/editor/?start=common-ivy/low-poly&seed=3');
  await waitForEditor(page);
  await page.getByLabel('Preview Host', { exact: true }).selectOption('trellis');
  await page.getByLabel('Climber Mode').selectOption('climb');
  await page.getByLabel('Reach limit').fill('2.5');
  await page.getByLabel('Reach limit').press('Enter');
  await expect.poll(async () => (await waitForEditor(page)).state).toMatchObject({ previewHost: 'trellis', climberMode: 'climb', reach: 2.5 });

  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export JSON' }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toMatch(/\.plant\.json$/);
  const json = await readFile((await download.path())!, 'utf8');
  expect(json).not.toMatch(/previewHost|climberMode|followHostSeason|trellis|"host"|"mode"/);
  expect(parseDefinition(json)).toEqual((await waitForEditor(page)).state?.definition);

  const code = page.locator('#export-code');
  await expect(code).toHaveValue(/const host: Host = \{\n {2}objects: \[trellis\],\n/);
  await expect(code).toHaveValue(/const plant = createPlant\(definition, \{ seed: 3, growth: 1, season: [\d.]+, host, mode: 'climb', reach: 2\.5 \}\);/);

  // The session is autosaved beside the Definition.
  await page.reload();
  expect((await waitForEditor(page)).state).toMatchObject({ previewHost: 'trellis', climberMode: 'climb', reach: 2.5 });
  await expect(page.getByLabel('Reach limit')).toHaveValue('2.5');
});
