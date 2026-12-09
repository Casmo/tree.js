// Runs the performance bench (scripts/performance/index.html) on this machine's GPU and prints one JSON
// line per scene. Usage: node scripts/performance/run.mjs [--port 5288] [--only <substring>]
// Needs Chromium with WebGPU on a real GPU (Vulkan); SwiftShader numbers are meaningless here.
/* global window, process, console, setTimeout */
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const args = process.argv.slice(2);
const opt = (name, fallback) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : fallback);
const port = Number(opt('port', 5288));
const only = opt('only', '');
const out = opt('out', '');

const SCENES = [
  // Forest of trees: Detail Levels off and on, static and animated.
  ...[1000, 5000, 10000, 25000, 50000, 100000].flatMap((n) => [
    ...(n <= 25000 ? [`scene=forest&count=${n}&lod=0&anim=none`] : []),
    `scene=forest&count=${n}&lod=1&anim=none`,
    `scene=forest&count=${n}&lod=1&anim=season`,
    `scene=forest&count=${n}&lod=1&anim=grow`,
  ]),
  // A Forest of shrubs (a hedge or flower beds).
  ...[10000, 50000, 100000].map((n) => `scene=forest&species=hydrangea&spacing=2&count=${n}&lod=1&anim=season`),
  // Ivy dressing half the Forest's Variants.
  ...[1000, 10000].map((n) => `scene=forest&count=${n}&lod=1&dress=1&anim=grow`),
  // Single Plants: each its own geometry and draw calls.
  ...[25, 100, 250].map((n) => `scene=plants&count=${n}&spacing=10&anim=grow`),
  // Climbers routed over their own wall each.
  ...[10, 50, 100].map((n) => `scene=ivy&count=${n}&anim=grow`),
].filter((q) => q.includes(only));

const server = spawn('npx', ['vite', '--port', String(port), '--strictPort'], { stdio: 'ignore' });
await new Promise((done) => setTimeout(done, 3000));
const browser = await chromium.launch({ args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-angle=vulkan', '--ignore-gpu-blocklist', '--enable-gpu'] });
const results = [];
try {
  for (const query of SCENES) {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    const errors = [];
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text().slice(0, 200)));
    await page.goto(`http://localhost:${port}/scripts/performance/?${query}&frames=${opt('frames', 60)}`);
    await page.waitForFunction(() => window.bench?.status !== 'loading', null, { timeout: 600_000 });
    const result = { ...(await page.evaluate(() => window.bench)), query, ...(errors.length && { errors }) };
    results.push(result);
    console.log(JSON.stringify(result));
    await page.close();
  }
} finally {
  await browser.close();
  server.kill();
  if (out) writeFileSync(out, JSON.stringify(results, null, 2));
}
