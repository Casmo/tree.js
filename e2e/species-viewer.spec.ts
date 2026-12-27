import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { requireBuild, serveStatic } from './static-site';
import { slow } from './slow';

// The Viewer on a Species Page (/plants/<species-id>/) in the built Pages artefact (`npm run build:pages`
// -> site/dist), served statically under /tree.js/ like GitHub Pages. Drawn with SwiftShader WebGPU.
const dist = resolve(import.meta.dirname, '../site/dist');
const SITE = 'https://example.test/tree.js/';

test.beforeEach(() => requireBuild(resolve(dist, 'editor/index.html'), 'npm run build:pages'));
test.describe.configure({ timeout: slow(90_000) });

/** Opens a Species Page and waits for its Viewer to reach `status` (default 'ready'). */
async function openViewer(page: Page, path: string, status = 'ready') {
  await serveStatic(page, { [SITE]: dist });
  const response = await page.goto(`${SITE}plants/${path}`);
  expect(response?.status()).toBe(200);
  await page.waitForFunction((status) => window.treeSite?.viewer?.status === status, status, { timeout: slow(60_000) });
}

const viewer = (page: Page) => page.evaluate(() => window.treeSite!.viewer!);
const query = (page: Page) => new URL(page.url()).search;
const growth = (page: Page) => page.getByRole('slider', { name: 'Growth' });
const season = (page: Page) => page.getByRole('slider', { name: 'Season' });
const timeOfDay = (page: Page) => page.getByRole('slider', { name: 'Time of Day' });
const snow = (page: Page) => page.getByRole('slider', { name: 'Snow Cover' });
const wind = (page: Page) => page.getByRole('switch', { name: 'Wind' });
const fruit = (page: Page) => page.getByRole('switch', { name: 'Fruit' });

test('the Viewer draws the Species in the remembered Style, turning slowly until touched', async ({ page }) => {
  await openViewer(page, 'oak/');
  const handle = await viewer(page);
  expect(handle.state).toEqual({ species: 'oak', style: 'realistic', seed: 1, growth: 1, season: 0.37, timeOfDay: 12, wind: true, fruit: true, flowers: true, snow: 0, host: 'wall', mode: 'auto' });
  expect(['webgpu', 'webgl2']).toContain(handle.backend);
  expect(handle.autoRotating).toBe(true);
  const canvas = page.locator('#species-stage canvas');
  await expect(canvas).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Style' })).toHaveValue('realistic');
  await expect(growth(page)).toHaveValue('1');
  await expect(season(page)).toHaveValue('0.37');

  // Dragging orbits the camera and stops the auto-rotate.
  await canvas.scrollIntoViewIfNeeded();
  const box = (await canvas.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 80, box.y + box.height / 2, { steps: 5 });
  await page.mouse.up();
  expect((await viewer(page)).autoRotating).toBe(false);
});

test('Growth and Season update the tree without regenerating it, and the URL', async ({ page }) => {
  await openViewer(page, 'apple/?style=low-poly');
  const before = await viewer(page);
  await growth(page).fill('0.4');
  await season(page).fill('0.8');
  await expect.poll(async () => (await viewer(page)).state).toMatchObject({ growth: 0.4, season: 0.8 });
  await expect.poll(() => query(page)).toBe('?style=low-poly&growth=0.4&season=0.8');
  await expect(page.getByText('40% grown')).toBeVisible();
  await expect(page.getByText('Winter', { exact: true })).toBeVisible();
  const after = await viewer(page);
  expect(after.generations).toBe(before.generations);
  expect(after.treeGrowth).toBeCloseTo(0.4);
  expect(after.treeSeason).toBeCloseTo(0.8);

  // Keyboard: the sliders are focusable and move with the arrow keys.
  await growth(page).focus();
  await page.keyboard.press('ArrowRight');
  await expect.poll(async () => (await viewer(page)).state.growth).toBeCloseTo(0.41);
  await expect.poll(() => query(page)).toContain('growth=0.41');
});

test('a shared URL restores the same Viewer state', async ({ page }) => {
  await openViewer(page, 'birch/?style=painterly&seed=4242&growth=0.5&season=0.62&time=7&wind=0');
  expect((await viewer(page)).state).toEqual({
    species: 'birch',
    style: 'painterly',
    seed: 4242,
    growth: 0.5,
    season: 0.62,
    timeOfDay: 7,
    wind: false,
    fruit: true,
    flowers: true,
    snow: 0,
    host: 'wall',
    mode: 'auto',
  });
  await expect(page.getByRole('combobox', { name: 'Style' })).toHaveValue('painterly');
  await expect(growth(page)).toHaveValue('0.5');
  await expect(season(page)).toHaveValue('0.62');
  await expect(page.locator('.species-snippet code')).toContainText('createTree(painterly.apply(birch), { seed: 4242 });');
  await expect(timeOfDay(page)).toHaveValue('7');
  await expect(wind(page)).not.toBeChecked();
  // Birch bears no Fruit and no Flowers: no Fruit or Flowers toggle, and a Tree has no Host or Climber Mode.
  await expect(fruit(page)).toHaveCount(0);
  await expect(page.getByRole('switch', { name: 'Flowers' })).toHaveCount(0);
  await expect(page.getByRole('combobox', { name: 'Host' })).toHaveCount(0);
  await expect(page.getByRole('combobox', { name: 'Climber Mode' })).toHaveCount(0);
  await expect.poll(() => query(page)).toBe('?style=painterly&seed=4242&growth=0.5&season=0.62&time=7&wind=0');
});

test('Time of Day moves the light from the midday sun to a dim moon in a dark sky, in the URL', async ({ page }) => {
  await openViewer(page, 'oak/?style=enchanted');
  const midday = await viewer(page);
  expect(midday.light).toEqual({ color: '#fff6e8', intensity: 2.6, height: expect.closeTo(0.81, 1) });
  expect(midday.background).toBe('#bcd3e2');
  await expect(page.getByText('12:00')).toBeVisible();

  await timeOfDay(page).fill('22');
  await expect.poll(async () => (await viewer(page)).state.timeOfDay).toBe(22);
  await expect.poll(() => query(page)).toBe('?style=enchanted&time=22');
  await expect(page.getByText('22:00')).toBeVisible();
  const night = await viewer(page);
  expect(night.light!.intensity).toBeLessThan(0.5);
  expect(night.light!.height).toBeGreaterThan(0);
  expect(night.background).not.toBe(midday.background);
  expect(night.generations).toBe(midday.generations);
  await expect.poll(async () => (await viewer(page)).status).toBe('ready');

  // Keyboard: a quarter of an hour per arrow key.
  await timeOfDay(page).focus();
  await page.keyboard.press('ArrowLeft');
  await expect.poll(() => query(page)).toBe('?style=enchanted&time=21.75');
});

test('the Wind toggle, the Snow Cover slider and the Fruit toggle update the tree and the URL', async ({ page }) => {
  await openViewer(page, 'apple/?style=low-poly');
  const before = await viewer(page);
  expect(before).toMatchObject({ fruitVisible: true, snowAmount: 0 });
  expect(before.windStrength).toBeGreaterThan(0);
  await expect(wind(page)).toBeChecked();
  await expect(fruit(page)).toBeChecked();

  await wind(page).uncheck();
  await expect.poll(async () => (await viewer(page)).windStrength).toBe(0);
  await expect.poll(() => query(page)).toBe('?style=low-poly&wind=0');

  await snow(page).fill('0.6');
  await expect.poll(async () => (await viewer(page)).snowAmount).toBeCloseTo(0.6);
  await expect(page.getByText('60% snow')).toBeVisible();
  await expect.poll(() => query(page)).toBe('?style=low-poly&wind=0&snow=0.6');

  await fruit(page).uncheck();
  await expect.poll(async () => (await viewer(page)).fruitVisible).toBe(false);
  await expect.poll(() => query(page)).toBe('?style=low-poly&wind=0&fruit=0&snow=0.6');
  const after = await viewer(page);
  expect(after.state).toMatchObject({ wind: false, fruit: false, snow: 0.6 });
  expect(after.generations).toBe(before.generations);

  // Toggles work from the keyboard (Space) too.
  await wind(page).focus();
  await page.keyboard.press('Space');
  await expect.poll(async () => (await viewer(page)).state.wind).toBe(true);
  await expect.poll(() => query(page)).toBe('?style=low-poly&fruit=0&snow=0.6');

  // The URL restores them, even across a Style change (a new tree keeps Fruit hidden).
  await openViewer(page, 'apple/?style=low-poly&time=6.5&wind=0&fruit=0&snow=0.4');
  const restored = await viewer(page);
  expect(restored).toMatchObject({ fruitVisible: false, windStrength: 0, snowAmount: 0.4 });
  await expect(timeOfDay(page)).toHaveValue('6.5');
  await expect(snow(page)).toHaveValue('0.4');
  await expect(wind(page)).not.toBeChecked();
  await expect(fruit(page)).not.toBeChecked();
  await page.getByRole('combobox', { name: 'Style' }).selectOption('painterly');
  await page.waitForFunction(() => window.treeSite?.viewer?.status === 'ready' && window.treeSite.viewer.state.style === 'painterly', null, { timeout: slow(60_000) });
  expect((await viewer(page)).fruitVisible).toBe(false);
});

test('New Seed grows another tree and puts its Seed in the URL and the snippet', async ({ page }) => {
  await openViewer(page, 'oak/?style=stylized&growth=0.8');
  const before = await viewer(page);
  await page.getByRole('button', { name: 'New Seed' }).click();
  await page.waitForFunction((seed) => window.treeSite?.viewer?.status === 'ready' && window.treeSite.viewer.state.seed !== seed, before.state.seed, {
    timeout: slow(60_000),
  });
  const after = await viewer(page);
  expect(after.generations).toBe(before.generations + 1);
  expect(after.state).toMatchObject({ growth: 0.8, style: 'stylized' });
  expect(after.treeGrowth).toBeCloseTo(0.8);
  await expect.poll(() => query(page)).toBe(`?style=stylized&seed=${after.state.seed}&growth=0.8`);
  await expect(page.locator('.species-snippet code')).toContainText(`{ seed: ${after.state.seed} }`);
  expect(await page.evaluate(() => (window.treeSite as { seed?: number } | undefined)?.seed)).toBe(after.state.seed);
});

test('the Style switch regenerates the tree and becomes the remembered Style', async ({ page }) => {
  await openViewer(page, 'oak/?season=0.6');
  const before = await viewer(page);
  await page.getByRole('combobox', { name: 'Style' }).selectOption('low-poly');
  await page.waitForFunction(() => window.treeSite?.viewer?.status === 'ready' && window.treeSite.viewer.state.style === 'low-poly', null, { timeout: slow(60_000) });
  expect((await viewer(page)).generations).toBe(before.generations + 1);
  await expect.poll(() => query(page)).toBe('?style=low-poly&season=0.6');
  expect(await page.evaluate(() => localStorage.getItem('tree-site:style'))).toBe('low-poly');
  await expect(page.locator('.species-snippet code')).toContainText('lowPoly.apply(oak)');
  await expect(page.getByRole('link', { name: 'All plants' })).toHaveAttribute('href', '../?style=low-poly');

  // Another Species Page, without ?style=, opens in the picked Style.
  await openViewer(page, 'birch/');
  expect((await viewer(page)).state.style).toBe('low-poly');
});

test('without WebGPU or WebGL2 the page keeps the image and says it needs a modern browser', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'gpu', { get: () => undefined });
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      return type === 'webgl2' || type === 'webgl' || type === 'webgpu' ? null : getContext.call(this, type as '2d', ...(rest as []));
    } as typeof getContext;
  });
  await openViewer(page, 'oak/?style=painterly', 'unsupported');
  await expect(page.locator('.species-image')).toBeVisible();
  await expect(page.locator('.species-image')).toHaveAttribute('src', '../thumbnails/oak-painterly.jpg');
  await expect(page.getByText(/needs a modern browser/)).toBeVisible();
  await expect(page.locator('#species-stage canvas')).toHaveCount(0);
  await expect(page.getByRole('slider')).toHaveCount(0);
});

test('when the Viewer fails after it started, the page shows the image and says so', async ({ page }) => {
  await openViewer(page, 'oak/?style=low-poly');
  // The Painterly Style's code fails to download: the next tree cannot be generated.
  await page.route(/\/assets\/painterly-[^/]*\.js$/, (route) => route.fulfill({ status: 404, body: '' }));
  await page.getByRole('combobox', { name: 'Style' }).selectOption('painterly');
  await page.waitForFunction(() => window.treeSite?.viewer?.status === 'error', undefined, { timeout: slow(30_000) });
  await expect(page.locator('.species-image')).toBeVisible();
  await expect(page.locator('.species-image')).toHaveAttribute('src', '../thumbnails/oak-painterly.jpg');
  await expect(page.getByText(/live 3D Viewer stopped working/)).toBeVisible();
  await expect(page.locator('#species-stage canvas')).toHaveCount(0);
  await expect(page.getByRole('slider')).toHaveCount(0);
});

test('without WebGPU the Viewer falls back to WebGL2', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'gpu', { get: () => undefined }));
  await openViewer(page, 'oak/?style=low-poly');
  expect((await viewer(page)).backend).toBe('webgl2');
  await expect(page.locator('#species-stage canvas')).toBeVisible();
});

test('on a phone the controls stack under the canvas', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await openViewer(page, 'sequoia/?style=low-poly');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  const canvas = (await page.locator('#species-stage canvas').boundingBox())!;
  const controls = (await page.getByRole('group', { name: 'Viewer' }).boundingBox())!;
  expect(controls.y).toBeGreaterThanOrEqual(canvas.y + canvas.height - 1);
  expect(canvas.width).toBeGreaterThan(300);
  for (const slider of [growth(page), season(page), timeOfDay(page), snow(page)]) expect((await slider.boundingBox())!.width).toBeGreaterThan(200);
  // The toggles are big enough to tap (their whole label is the target).
  for (const toggle of [page.locator('.viewer-wind'), page.locator('.viewer-fruit')]) expect((await toggle.boundingBox())!.height).toBeGreaterThanOrEqual(32);
});
