// lod.cull (ADR 0041) on WebGPU: fewer trees are drawn, and the picture stays exactly the same.
import { expect, test, type Page } from '@playwright/test';
import { slow } from './slow';

test.describe.configure({ timeout: slow(120_000) }); // two pages, slow when the machine is busy

async function draw(page: Page, cull: boolean) {
  await page.goto(`/scripts/performance/?scene=forest&style=low-poly&count=100&lod=1&frames=2&anim=none${cull ? '&cull=1' : ''}`);
  await page.waitForFunction(() => (window as unknown as { bench?: { status: string } }).bench?.status !== 'loading', null, { timeout: slow(60_000) });
  const bench = await page.evaluate(() => (window as unknown as { bench: { status: string; levels: { full: number; light: number; impostor: number } } }).bench);
  expect(bench.status).toBe('done');
  await page.addStyleTag({ content: '#status { display: none; }' });
  return { image: await page.locator('canvas').screenshot(), trees: bench.levels.full + bench.levels.light + bench.levels.impostor };
}

test('leaves out the trees outside the view without changing the picture', async ({ page }) => {
  const all = await draw(page, false);
  const culled = await draw(page, true);
  expect(all.trees).toBeGreaterThanOrEqual(100);
  expect(culled.trees).toBeGreaterThan(0);
  expect(culled.trees).toBeLessThan(all.trees);
  expect(culled.image.equals(all.image)).toBe(true);
});
