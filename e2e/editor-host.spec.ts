// Host authoring and Climber Sculpts in the Tree Editor (ADR 0038, ADR 0031, #231): Attachment Points (presets, a
// click on the Host or in the air, a name, the gizmo, typed places, removal) and Clear Zones are Host changes the
// Climber re-routes on with a transition, which "Settle now" skips; an own glTF's attach_* empties come in as
// points; everything survives a reload and is in the exported host snippet, never in the Definition. Cut, Leaves
// and Move work on a Strand, and Dormant Sculpts are listed greyed out and can be removed.
import { expect, test, type Page } from '@playwright/test';
import type { ClimberSkeleton } from '../src/index';
import type { EditorState } from '../editor/src/store';
import { slow } from './slow';

test.use({ viewport: { width: 1100, height: 760 } });

/** Waits until the preview shows the latest state (no Host loading, no Climber routing, no Re-route playing). */
async function waitForEditor(page: Page) {
  const settled = () =>
    window.treeEditor?.status !== 'loading' && window.treeEditor?.preview?.routing !== true && window.treeEditor?.preview?.rerouting !== true;
  await page.waitForFunction(settled, null, { timeout: slow(60_000) });
  await page.evaluate(() => new Promise(requestAnimationFrame));
  await page.waitForFunction(settled, null, { timeout: slow(60_000) });
  return page.evaluate(() => {
    const { status, error, store, preview } = window.treeEditor;
    const skeleton = preview?.plant?.data.skeleton as ClimberSkeleton | undefined;
    const nodes = skeleton?.strands?.flatMap((strand) => strand.nodes) ?? [];
    return {
      status,
      error,
      state: store!.state as EditorState,
      uuid: preview?.plant?.uuid,
      points: preview!.points.map((point) => ({ name: point.name, position: [...point.position] })),
      dormant: skeleton?.dormant ?? [],
      // What the Climber looks like: every Strand node's position, summed.
      shape: nodes.reduce((sum, node) => sum + node.position[0]! * 3 + node.position[1]! * 5 + node.position[2]! * 7, 0).toFixed(3),
    };
  });
}

/** Counts the Re-routes of the Climber on show from now on, and whether each played a transition. */
async function watchReroutes(page: Page) {
  await page.evaluate(() => {
    const plant = window.treeEditor.preview!.plant!;
    const seen: boolean[] = [];
    (window as unknown as { reroutes: boolean[] }).reroutes = seen;
    plant.addEventListener('rerouted', () => seen.push(plant.children.some((child) => child.name.endsWith('(incoming)'))));
  });
  return {
    /** Waits for one more Re-route than `before` and returns whether every one so far played a transition. */
    next: async (before: number) => {
      await page.waitForFunction((n) => (window as unknown as { reroutes: boolean[] }).reroutes.length > n, before, { timeout: slow(60_000) });
      return page.evaluate(() => (window as unknown as { reroutes: boolean[] }).reroutes);
    },
  };
}

/** Where a point around the Rooting Point shows on the page. */
async function screenOf(page: Page, position: readonly number[]) {
  return page.evaluate((p) => {
    const { preview } = window.treeEditor;
    const camera = preview!.camera;
    const v = camera.position.clone().set(p[0]!, p[1]!, p[2]!).project(camera);
    const rect = preview!.renderer.domElement.getBoundingClientRect();
    return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height };
  }, position);
}

/** A self-contained glTF: a 3 x 2 m wall face 10 cm behind the Rooting Point, with `attach_top` and `ATTACH_Left` empties. */
function wallGltf(): Buffer {
  const positions = new Float32Array([-1.5, 0, -0.1, 1.5, 0, -0.1, 1.5, 2, -0.1, -1.5, 2, -0.1]);
  const indices = new Uint16Array([0, 1, 2, 0, 2, 3]);
  const bytes = Buffer.concat([Buffer.from(positions.buffer), Buffer.from(indices.buffer)]);
  const gltf = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0, 1, 2] }],
    nodes: [{ name: 'my wall', mesh: 0 }, { name: 'attach_top', translation: [0.4, 2, -0.1] }, { name: 'ATTACH_Left', translation: [-1, 1.2, -0.1] }],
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

test('Attachment Points: presets, a click on the Host and in the air, a name, the gizmo, removal; each a Re-route with a transition', async ({ page }) => {
  test.setTimeout(slow(180_000));
  await page.goto('/editor/?start=common-ivy/low-poly&seed=1');
  const start = await waitForEditor(page);
  expect(start.status).toBe('rendered');
  await expect(page.locator('#panel-host')).toBeVisible();
  // The Wall brings its preset points, on top of it.
  expect(start.state.points).toBeNull();
  expect(start.points.map((point) => point.name)).toEqual(['top-1', 'top-2', 'top-3', 'top-4', 'top-5']);
  await expect(page.getByLabel('Attachment Point 1 name')).toHaveValue('top-1');
  const reroutes = await watchReroutes(page);
  let count = 0;
  /** Waits for the Re-route of an edit: the same Climber (not a fresh one), with a transition (and a new shape). */
  const rerouted = async (before: { uuid?: string; shape: string }, reshaped = true) => {
    const seen = await reroutes.next(count);
    count = seen.length;
    expect(seen.every(Boolean)).toBe(true);
    const after = await waitForEditor(page);
    expect(after.uuid).toBe(before.uuid);
    if (reshaped) expect(after.shape).not.toBe(before.shape);
    // The Climber's Host holds the points as listed.
    expect(await page.evaluate(() => window.treeEditor.preview!.liveHost!.points!.map((point) => point.name))).toEqual(after.points.map((point) => point.name));
    return after;
  };

  // A click on the Wall's face puts a point there.
  await page.getByRole('button', { name: 'Add point' }).click();
  await expect(page.getByRole('button', { name: 'Add point' })).toHaveAttribute('aria-pressed', 'true');
  const onWall = await screenOf(page, [-0.6, 0.6, -0.1]);
  await page.mouse.click(onWall.x, onWall.y);
  const added = await rerouted(start);
  expect(added.state.points).toHaveLength(6);
  const point = added.state.points![5]!;
  expect(point.name).toBe('point 1');
  expect(point.position[2]).toBeCloseTo(-0.1, 2);
  expect(point.position[0]).toBeCloseTo(-0.6, 1);
  expect(point.position[1]).toBeCloseTo(0.6, 1);

  // A name.
  await page.getByLabel('Attachment Point 6 name').fill('nail');
  await page.getByLabel('Attachment Point 6 name').press('Enter');
  await expect.poll(async () => (await waitForEditor(page)).state.points?.[5]?.name).toBe('nail');

  // Typed where it is.
  const named = await waitForEditor(page);
  await page.getByLabel('Attachment Point 6 y').fill('1.2');
  await page.getByLabel('Attachment Point 6 y').press('Enter');
  const typed = await rerouted(named);
  expect(typed.state.points![5]).toEqual({ name: 'nail', position: [point.position[0], 1.2, point.position[2]] });

  // The gizmo (on the point just added): drag its centre handle sideways.
  await expect(page.getByRole('button', { name: 'Move Attachment Point nail with the gizmo' })).toHaveAttribute('aria-pressed', 'true');
  await page.evaluate(() => new Promise(requestAnimationFrame));
  const handle = await screenOf(page, typed.state.points![5]!.position);
  await page.mouse.move(handle.x, handle.y);
  await page.mouse.down();
  await page.mouse.move(handle.x + 30, handle.y, { steps: 5 });
  await page.mouse.move(handle.x + 60, handle.y, { steps: 5 });
  await page.mouse.up();
  const dragged = await rerouted(typed);
  expect(dragged.state.points![5]!.name).toBe('nail');
  expect(dragged.state.points![5]!.position[0]).toBeGreaterThan(typed.state.points![5]!.position[0] + 0.1);
  await page.getByRole('button', { name: 'Move Attachment Point nail with the gizmo' }).click();

  // In the air: above the Wall, nothing of the Host under the pointer.
  await page.getByRole('button', { name: 'Add point' }).click();
  const air = await screenOf(page, [0.8, 2.6, 0.4]);
  await page.mouse.click(air.x, air.y);
  // (no Strand may come near it: the Climber need not change)
  const inAir = await rerouted(dragged, false);
  expect(inAir.state.points).toHaveLength(7);
  expect(inAir.state.points![6]!.name).toBe('point 1');
  expect(inAir.state.points![6]!.position[1]).toBeGreaterThan(1.9);

  // A preset can be removed.
  await page.getByRole('button', { name: 'Remove Attachment Point top-1' }).click();
  const removed = await rerouted(inAir);
  expect(removed.state.points!.map((p) => p.name)).toEqual(['top-2', 'top-3', 'top-4', 'top-5', 'nail', 'point 1']);
  // The Definition holds none of it.
  expect(JSON.stringify(removed.state.definition)).not.toMatch(/nail|top-2|points/);
});

test('Clear Zones: add, size, move and remove a box; the Climber stops at it; Settle now skips the transition', async ({ page }) => {
  test.setTimeout(slow(180_000));
  await page.goto('/editor/?start=common-ivy/low-poly&seed=1');
  const start = await waitForEditor(page);
  const reroutes = await watchReroutes(page);

  await page.getByRole('button', { name: 'Add Clear Zone' }).click();
  await expect.poll(async () => (await waitForEditor(page)).state.clearZones).toHaveLength(1);
  let seen = await reroutes.next(0);
  // A window in the Wall, just above the Rooting Point.
  for (const [label, value] of [['x', '0'], ['y', '0.9'], ['z', '-0.1'], ['width', '1.2'], ['height', '0.8'], ['depth', '0.4']] as const) {
    await page.getByLabel(`Clear Zone 1 ${label}`).fill(value);
    await page.getByLabel(`Clear Zone 1 ${label}`).press('Enter');
  }
  await expect.poll(async () => (await waitForEditor(page)).state.clearZones).toEqual([{ position: [0, 0.9, -0.1], size: [1.2, 0.8, 0.4] }]);
  seen = await reroutes.next(seen.length);
  expect(seen.every(Boolean)).toBe(true);
  const zoned = await waitForEditor(page);
  expect(zoned.uuid).toBe(start.uuid);
  expect(zoned.shape).not.toBe(start.shape);
  // No Strand runs into the window.
  const inside = await page.evaluate(() => {
    const skeleton = window.treeEditor.preview!.plant!.data.skeleton as ClimberSkeleton;
    return skeleton.strands.flatMap((s) => s.nodes).filter(({ position: [x, y, z] }) => Math.abs(x) < 0.55 && Math.abs(y - 0.9) < 0.35 && Math.abs(z + 0.1) < 0.15).length;
  });
  expect(inside).toBe(0);

  // Moved: a Re-route whose transition "Settle now" ends at once.
  const settle = page.locator('#settle-now');
  await expect(settle).toBeHidden();
  const before = seen.length;
  await page.getByLabel('Clear Zone 1 x').fill('0.8');
  await page.getByLabel('Clear Zone 1 x').press('Enter');
  await expect(settle).toBeVisible();
  await reroutes.next(before);
  const settledIn = await page.evaluate(async () => {
    const begin = performance.now();
    document.getElementById('settle-now')!.click();
    await window.treeEditor.preview!.plant!.settled;
    return performance.now() - begin;
  });
  // The transition plays 1.5 s: settled long before that.
  expect(settledIn).toBeLessThan(300);
  await expect(settle).toBeHidden();
  const moved = await waitForEditor(page);
  expect(moved.state.clearZones[0]!.position).toEqual([0.8, 0.9, -0.1]);
  expect(await page.evaluate(() => window.treeEditor.preview!.plant!.children.some((child) => child.name.endsWith('(incoming)')))).toBe(false);

  // Removed: the Climber grows back into the window.
  await page.getByRole('button', { name: 'Remove Clear Zone 1' }).click();
  await expect.poll(async () => (await waitForEditor(page)).state.clearZones).toEqual([]);
  await expect.poll(async () => (await waitForEditor(page)).shape).toBe(start.shape);
});

test('points and Clear Zones survive a reload and are in the exported host snippet; an own glTF brings its attach_* points', async ({ page }) => {
  test.setTimeout(slow(180_000));
  await page.goto('/editor/?start=common-ivy/low-poly&seed=2');
  await waitForEditor(page);
  await page.getByRole('button', { name: 'Remove Attachment Point top-3' }).click();
  await page.getByLabel('Attachment Point 1 name').fill('hook');
  await page.getByLabel('Attachment Point 1 name').press('Enter');
  await page.getByRole('button', { name: 'Add Clear Zone' }).click();
  await page.getByLabel('Clear Zone 1 y').fill('1.5');
  await page.getByLabel('Clear Zone 1 y').press('Enter');
  const edited = await waitForEditor(page);
  expect(edited.state.points!.map((p) => p.name)).toEqual(['hook', 'top-2', 'top-4', 'top-5']);
  expect(edited.state.clearZones[0]!.position[1]).toBe(1.5);

  const code = page.locator('#export-code');
  await expect(code).toHaveValue(/\{ name: 'hook', position: \[-1\.2, 1\.8, -0\.1\] \},/);
  await expect(code).toHaveValue(/clear: \[clearZone\(\[[-\d., ]+\], \[0\.6, 0\.6, 0\.6\]\)\]/);
  await expect(code).not.toHaveValue(/'top-3'/);

  await page.reload();
  const reloaded = await waitForEditor(page);
  expect(reloaded.state.points).toEqual(edited.state.points);
  expect(reloaded.state.clearZones).toEqual(edited.state.clearZones);
  expect(reloaded.shape).toBe(edited.shape);
  await expect(page.getByLabel('Attachment Point 1 name')).toHaveValue('hook');
  await expect(page.getByLabel('Clear Zone 1 y')).toHaveValue('1.5');

  // An own glTF: its attach_* empties come in as named points (the Wall's are gone), written as the helper call.
  await page.locator('#preview-host-file').setInputFiles({ name: 'my-wall.gltf', mimeType: 'model/gltf+json', buffer: wallGltf() });
  await expect.poll(async () => (await waitForEditor(page)).state.previewHost, { timeout: slow(60_000) }).toBe('gltf');
  await expect.poll(async () => (await waitForEditor(page)).points).toEqual([
    { name: 'top', position: [0.4, 2, -0.1] },
    { name: 'Left', position: [-1, 1.2, -0.1] },
  ]);
  await expect(page.getByLabel('Attachment Point 2 name')).toHaveValue('Left');
  await expect(code).toHaveValue(/points: attachmentPointsFrom\(model\.scene\)/);
  // Edited, they are written out.
  await page.getByLabel('Attachment Point 2 name').fill('left hook');
  await page.getByLabel('Attachment Point 2 name').press('Enter');
  await expect(code).toHaveValue(/\{ name: 'left hook', position: \[-1, 1\.2, -0\.1\] \},/);
  await expect(code).not.toHaveValue(/attachmentPointsFrom/);
});

test('Climber Sculpts: Cut, Leaves and Move on a Strand; a Dormant Sculpt shows greyed out and can be removed', async ({ page }) => {
  test.setTimeout(slow(180_000));
  await page.goto('/editor/?start=common-ivy/low-poly&seed=1');
  await waitForEditor(page);
  await expect(page.locator('#panel-sculpt')).toBeVisible();
  const sculpts = async () => (await waitForEditor(page)).state.definition as { climber: { sculpts: { action: string; strand: string; distance: number }[] } };

  /** A node of a Strand as the preview shows it, chosen in the page. */
  const nodeOn = (pick: string) =>
    page.evaluate((source) => {
      const skeleton = window.treeEditor.preview!.plant!.data.skeleton as ClimberSkeleton;
      return new Function('strands', `return (${source})(strands);`)(skeleton.strands) as { strand: string; position: number[] } | null;
    }, pick);

  // Leaves: a click on a Leader, halfway up.
  await page.getByRole('button', { name: 'Leaves', exact: true }).click();
  await page.locator('#sculpt-coverage').fill('0');
  const leader = (await nodeOn(`(strands) => { const s = strands[0]; const n = s.nodes[Math.floor(s.nodes.length / 2)]; return { strand: s.id, position: n.position }; }`))!;
  let at = await screenOf(page, leader.position);
  await page.mouse.click(at.x, at.y);
  await expect.poll(async () => (await sculpts()).climber.sculpts.map((s) => s.action)).toEqual(['leaves']);

  // Cut: a click on a Strand.
  await page.getByRole('button', { name: 'Cut', exact: true }).click();
  const tip = (await nodeOn(`(strands) => { const s = strands.find((s) => s.level === 1 && s.nodes.length > 10); const n = s.nodes[6]; return { strand: s.id, position: n.position }; }`))!;
  at = await screenOf(page, tip.position);
  await page.mouse.click(at.x, at.y);
  await expect.poll(async () => (await sculpts()).climber.sculpts.map((s) => s.action)).toEqual(['leaves', 'cut']);

  // Move: drag a Curtain hanging free over the Wall's top.
  await page.getByRole('button', { name: 'Move', exact: true }).click();
  const curtain = await nodeOn(`(strands) => {
    const holds = (n) => n.normal !== null || n.free === 0;
    for (const s of strands) {
      const i = s.nodes.findIndex((n) => n.free > 0.25);
      if (i > 0 && !s.nodes.slice(i).some(holds)) return { strand: s.id, position: s.nodes[i].position };
    }
    return null;
  }`);
  expect(curtain).not.toBeNull();
  at = await screenOf(page, curtain!.position);
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await page.mouse.move(at.x + 20, at.y - 10, { steps: 4 });
  await page.mouse.move(at.x + 40, at.y - 20, { steps: 4 });
  await page.mouse.up();
  await expect.poll(async () => (await sculpts()).climber.sculpts.map((s) => s.action)).toEqual(['leaves', 'cut', 'move']);
  await expect(page.locator('#sculpt-list li')).toHaveCount(3);
  await expect(page.locator('#sculpt-list li.dormant')).toHaveCount(0);

  // A Clear Zone round the Leader's foot: the Leader stops before the Leaves point, which goes Dormant.
  await page.locator('#sculpt-tool-none').click();
  await page.getByRole('button', { name: 'Add Clear Zone' }).click();
  const foot = (await nodeOn(`(strands) => ({ strand: strands[0].id, position: strands[0].nodes[2].position })`))!;
  for (const [axis, value] of [['x', foot.position[0]], ['y', foot.position[1]], ['z', foot.position[2]]] as const) {
    await page.getByLabel(`Clear Zone 1 ${axis}`).fill(String(Math.round(value! * 1000) / 1000));
    await page.getByLabel(`Clear Zone 1 ${axis}`).press('Enter');
  }
  await expect.poll(async () => (await waitForEditor(page)).dormant).toContain(0);
  const dormant = page.locator('#sculpt-list li.dormant');
  await expect(dormant.first()).toContainText('not reached on this Host');
  await expect(dormant.first()).toHaveCSS('opacity', '0.5');
  // Removed: the Leaves Sculpt is gone from the Definition.
  await dormant.first().getByRole('button').click();
  await expect.poll(async () => (await sculpts()).climber.sculpts.map((s) => s.action)).toEqual(['cut', 'move']);
});
