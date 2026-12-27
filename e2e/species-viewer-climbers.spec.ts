import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { requireBuild, serveStatic } from './static-site';
import { slow } from './slow';

// Climbers in the Species Page Viewer (ADR 0034), in the built Pages artefact (`npm run build:pages` -> site/dist):
// a Climber grows over the stone Wall Demo Host by default; the Host picker re-grows it on the Trellis or a
// Catalogue Oak, the Climber Mode picker re-grows it in another mode, and the Flowers toggle hides its Flowers.
// No auto-rotate (reduced motion) and no Wind, so the canvas only changes when the plant does.
const dist = resolve(import.meta.dirname, '../site/dist');
const SITE = 'https://example.test/tree.js/';

test.beforeEach(() => requireBuild(resolve(dist, 'editor/index.html'), 'npm run build:pages'));
test.describe.configure({ timeout: slow(120_000) });

async function openViewer(page: Page, path: string) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await serveStatic(page, { [SITE]: dist });
  const response = await page.goto(`${SITE}plants/${path}`);
  expect(response?.status()).toBe(200);
  await ready(page);
}

const ready = (page: Page) => page.waitForFunction(() => window.treeSite?.viewer?.status === 'ready', null, { timeout: slow(90_000) });
const viewer = (page: Page) => page.evaluate(() => window.treeSite!.viewer!);
const query = (page: Page) => new URL(page.url()).search;
const canvas = (page: Page) => page.locator('#species-stage canvas').screenshot();
const hostPicker = (page: Page) => page.getByRole('combobox', { name: 'Host' });
const modePicker = (page: Page) => page.getByRole('combobox', { name: 'Climber Mode' });

/** Changes the Viewer with `act` and waits until it has grown one more plant and drawn it. */
async function regrown(page: Page, act: () => Promise<unknown>) {
  const before = (await viewer(page)).generations;
  await act();
  await expect.poll(async () => (await viewer(page)).generations, { timeout: slow(90_000) }).toBe(before + 1);
  await ready(page);
  return viewer(page);
}

test('a Climber grows on the Wall, and switching to the Trellis and the Tree re-grows it there', async ({ page }) => {
  await openViewer(page, 'common-ivy/?style=low-poly&wind=0');
  const wall = await viewer(page);
  expect(wall).toMatchObject({ host: 'wall', ridesTree: false, state: { host: 'wall', mode: 'auto' } });
  expect(wall.route).not.toBe(0);
  await expect(hostPicker(page)).toHaveValue('wall');
  await expect(hostPicker(page).locator('option')).toHaveText(['Wall', 'Trellis', 'Tree']);
  const onWall = await canvas(page);

  const trellis = await regrown(page, () => hostPicker(page).selectOption('trellis'));
  expect(trellis).toMatchObject({ host: 'trellis', ridesTree: false });
  expect(trellis.route).not.toBe(wall.route);
  await expect.poll(() => query(page)).toBe('?style=low-poly&wind=0&host=trellis');
  expect((await canvas(page)).equals(onWall)).toBe(false);

  // The Tree: a Catalogue Oak, which the Climber Rides.
  const tree = await regrown(page, () => hostPicker(page).selectOption('tree'));
  expect(tree).toMatchObject({ host: 'tree', ridesTree: true });
  await expect.poll(() => query(page)).toBe('?style=low-poly&wind=0&host=tree');

  // A shared link opens on the same Host.
  await page.reload();
  await ready(page);
  expect(await viewer(page)).toMatchObject({ host: 'tree', ridesTree: true });
  await expect(hostPicker(page)).toHaveValue('tree');
});

test('the Climber Mode picker re-grows the Climber in that mode', async ({ page }) => {
  await openViewer(page, 'common-ivy/?style=low-poly&wind=0');
  const auto = await viewer(page);
  const before = await canvas(page);
  await expect(modePicker(page).locator('option')).toHaveText(['Auto', 'Climb', 'Trail']);
  const trail = await regrown(page, () => modePicker(page).selectOption('trail'));
  expect(trail.state.mode).toBe('trail');
  expect(trail.route).not.toBe(auto.route);
  await expect.poll(() => query(page)).toBe('?style=low-poly&wind=0&mode=trail');
  expect((await canvas(page)).equals(before)).toBe(false);
});

test('the Flowers toggle hides and shows the Flowers without re-growing the Climber', async ({ page }) => {
  // The rose's June flush.
  await openViewer(page, 'climbing-rose/?style=low-poly&wind=0&season=0.3');
  const flowers = page.getByRole('switch', { name: 'Flowers' });
  await expect(flowers).toBeChecked();
  const before = await viewer(page);
  expect(before.flowersVisible).toBe(true);
  const withFlowers = await canvas(page);

  await flowers.uncheck();
  await expect.poll(async () => (await viewer(page)).flowersVisible).toBe(false);
  await expect.poll(() => query(page)).toBe('?style=low-poly&season=0.3&wind=0&flowers=0');
  await ready(page);
  expect((await canvas(page)).equals(withFlowers)).toBe(false);
  expect((await viewer(page)).generations).toBe(before.generations);

  await flowers.check();
  await expect.poll(async () => (await viewer(page)).flowersVisible).toBe(true);
});
