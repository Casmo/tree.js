import { expect, test, type Page } from '@playwright/test';
import { slow } from './slow';

async function render(page: Page, query: string) {
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.goto(`/examples/forest/?${query}`);
  await page.waitForFunction(() => window.forestExample?.status !== 'loading', null, { timeout: slow(60_000) });
  return { result: await page.evaluate(() => window.forestExample), errors };
}

const mask = (page: Page) => ({ mask: [page.locator('#status')] });

test('a forest of 400 trees costs one draw call per Variant and material (WebGPU)', async ({ page }) => {
  const { result, errors } = await render(page, 'trees=400&variants=4');
  expect(errors).toEqual([]);
  // 4 Variants x (wood + leaves), plus the ground and the background.
  expect(result).toMatchObject({ status: 'rendered', backend: 'webgpu', trees: 400, drawCalls: 4 * 2 + 2 });
  await expect(page.locator('canvas')).toHaveScreenshot('forest-webgpu.png', mask(page));
});

test('a forest on the WebGL2 fallback of WebGPURenderer', async ({ page }) => {
  const { result, errors } = await render(page, 'trees=400&variants=4&backend=webgl');
  expect(errors).toEqual([]);
  expect(result).toMatchObject({ status: 'rendered', backend: 'webgl2', drawCalls: 10 });
  await expect(page.locator('canvas')).toHaveScreenshot('forest-webgl2.png', mask(page));
});

test('a lod Forest on the WebGL2 fallback draws every tree in full, exactly as without lod', async ({ page }) => {
  const warnings: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'warning' && m.text().includes('tree.js')) warnings.push(m.text());
  });
  const { result, errors } = await render(page, 'trees=400&variants=4&backend=webgl&lod=55,200');
  expect(errors).toEqual([]);
  expect(warnings).toHaveLength(1); // Detail Levels need WebGPU
  expect(result).toMatchObject({ status: 'rendered', backend: 'webgl2', trees: 400 });
  expect(result.levels).toBeUndefined();
  await expect(page.locator('canvas')).toHaveScreenshot('forest-webgl2.png', mask(page));
});

test('per-tree Growth and Season: young at the back, autumn on the right', async ({ page }) => {
  const { result } = await render(page, 'trees=400&uneven=1');
  expect(result).toMatchObject({ status: 'rendered', backend: 'webgpu' });
  await expect(page.locator('canvas')).toHaveScreenshot('forest-uneven-webgpu.png', mask(page));
});

test('cutting trees leaves the others as they were', async ({ page }) => {
  const { result } = await render(page, 'trees=400&cut=3');
  expect(result).toMatchObject({ status: 'rendered', trees: 400 - Math.ceil(400 / 3) });
  await expect(page.locator('canvas')).toHaveScreenshot('forest-cut-webgpu.png', mask(page));
});

test('Wind sways every tree with its own phase', async ({ page }) => {
  const { result } = await render(page, 'trees=400&wind=2&windTime=3');
  expect(result).toMatchObject({ status: 'rendered' });
  await expect(page.locator('canvas')).toHaveScreenshot('forest-wind-webgpu.png', mask(page));
});

for (const [style, form] of [
  ['stylized', 'broadleaf'],
  ['realistic', 'conifer'],
] as const) {
  test(`a ${style} ${form} forest (Style materials and textures, instanced)`, async ({ page }) => {
    const { result, errors } = await render(page, `trees=100&style=${style}&form=${form}`);
    expect(errors).toEqual([]);
    // The stylized broadleaf blossoms (ADR 0026): a third mesh (Flowers) per Variant.
    const meshes = style === 'stylized' ? 3 : 2;
    expect(result).toMatchObject({ status: 'rendered', backend: 'webgpu', drawCalls: 4 * meshes + 2 });
    await expect(page.locator('canvas')).toHaveScreenshot(`forest-${style}-${form}-webgpu.png`, mask(page));
  });
}

test('a Forest of a fruiting Definition shows Fruit on every instance (a third mesh per Variant)', async ({ page }) => {
  const { result, errors } = await render(page, 'trees=100&variants=4&fruit=round');
  expect(errors).toEqual([]);
  // 4 Variants x (wood + leaves + fruit), plus the ground and the background.
  expect(result).toMatchObject({ status: 'rendered', backend: 'webgpu', trees: 100, fruitInstances: 100, drawCalls: 4 * 3 + 2 });
  await expect(page.locator('canvas')).toHaveScreenshot('forest-fruit-webgpu.png', mask(page));
});

test('a Forest of a Species shows its Root Flare and Roots on every Variant', async ({ page }) => {
  const { result, errors } = await render(page, 'trees=36&species=oak&style=low-poly&season=0.2');
  expect(errors).toEqual([]);
  // Oak (strong tier): 7 Roots per Stem; 4 Variants x (wood + leaves + Fruit), plus the ground and the background.
  expect(result).toMatchObject({ status: 'rendered', backend: 'webgpu', trees: 36, roots: 7, drawCalls: 4 * 3 + 2 });
  await expect(page.locator('canvas')).toHaveScreenshot('forest-species-oak-webgpu.png', mask(page));
});

// Issue 168: above 1,024 trees in one Variant three.js turned the plain instance matrix into four vertex
// attributes, which pushed the leaves of a Definition with Material Features past WebGPU's 16 vertex
// inputs: the leaves pipeline failed and every frame was dropped. On WebGPU the matrices now live in a
// storage buffer; the WebGL2 fallback keeps the plain attribute (no storage buffers there).
for (const [name, extra] of [
  ['WebGPU', '&species=oak&style=stylized'],
  ['WebGPU, Detail Levels', '&species=oak&style=stylized&lod=12,40,0.1'],
  ['WebGL2 fallback, plain matrices', '&backend=webgl'],
] as const) {
  test(`a Variant of 1,100 trees builds its leaves pipeline (${name})`, async ({ page }) => {
    test.setTimeout(slow(120_000));
    const warnings: string[] = [];
    page.on('console', (m) => {
      if (/pipeline|exceeds|invalid/i.test(m.text())) warnings.push(m.text());
    });
    const { result, errors } = await render(page, `trees=1100&variants=1&wind=1${extra}`);
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    expect(errors).toEqual([]);
    expect(warnings).toEqual([]);
    expect(result).toMatchObject({ status: 'rendered', trees: 1100, backend: extra.includes('webgl') ? 'webgl2' : 'webgpu' });
  });
}
