// Captures the README hero (scripts/readme-hero/main.ts) frame by frame: a slow 20 s loop at 60 fps
// (fixed camera; the garden grows, goes through a year and is taken back).
//   npm run readme-hero                     # docs/images/hero.webp (README), hero.mp4 and hero-social.png
//   npm run readme-hero -- --stills 0,2.5,5 # PNG stills only (hero-<t>.png in the repository root, git-ignored)
//   npm run readme-hero -- --no-banner      # the plain background, without the npm / GitHub banner
//   npm run readme-hero -- --swiftshader    # no GPU: SwiftShader (slow)
//   README_HERO_PORT=5291 npm run readme-hero
// Frames are rendered offline (one at a time, Wind and Season pinned to the frame), so the video is smooth at
// 60 fps whatever the machine. Outputs:
//   hero.mp4         1280x640 (GitHub's social preview size), H.264, 60 fps, for the site and social posts;
//   hero.webp        720x360 animated WebP, 30 fps (--webp-fps), loops forever: GitHub shows it inline in the README
//                    (it does not play a video file from the repository);
//   hero-social.png  a summer frame (the garden fully grown) at 1280x640, the repository's social preview.
// Needs ffmpeg with libx264 and libwebp.
/* global window, navigator, process, console */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';

const root = resolve(import.meta.dirname, '../..');
const out = resolve(root, 'docs/images');
const args = process.argv.slice(2);
const option = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const WIDTH = 1280;
const HEIGHT = 640;
/** Seconds into the loop of the social preview frame (summer, every plant fully grown). */
const SOCIAL_AT = 8;
const stills = option('stills', null)?.split(',').map(Number);
const banner = !args.includes('--no-banner');
const suffix = banner ? '' : '-background';

const server = await createServer({ root, configFile: resolve(root, 'vite.config.ts'), server: { port: Number(process.env.README_HERO_PORT ?? 5291), strictPort: false }, logLevel: 'error' });
await server.listen();
const BASE = server.resolvedUrls.local[0].replace(/\/$/, '');

const gpu = ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-angle=vulkan', '--ignore-gpu-blocklist', '--enable-gpu'];
const swiftshader = ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-angle=swiftshader', '--use-webgpu-adapter=swiftshader', '--ignore-gpu-blocklist'];
const browser = await chromium.launch({ args: args.includes('--swiftshader') ? swiftshader : gpu });

const ffmpeg = (...a) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...a], { stdio: 'inherit' });
const kb = (file) => `${Math.round(statSync(file).size / 1024)} kB`;

let failed = false;
const dir = mkdtempSync(join(tmpdir(), 'readme-hero-'));
try {
  const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT } });
  page.on('pageerror', (error) => console.error(`page error: ${error.message}`));
  page.on('console', (message) => message.type() === 'error' && console.error(`console: ${message.text()}`));
  await page.goto(`${BASE}/scripts/readme-hero/${banner ? '' : '?banner=0'}`);
  await page.waitForFunction(() => ['ready', 'error'].includes(window.readmeHero?.status), null, { timeout: 300_000 });
  const state = await page.evaluate(() => ({ ...window.readmeHero }));
  if (state.status === 'error') throw new Error(state.error);
  const adapter = await page.evaluate(async () => (await navigator.gpu?.requestAdapter())?.info?.architecture ?? 'webgl');
  console.log(`renderer ${adapter || 'webgpu'}, ${WIDTH}x${HEIGHT}, ${state.frames} frames at ${state.fps} fps`);

  if (stills) {
    for (const t of stills) {
      await page.evaluate((frame) => window.readmeHero.show(frame), Math.round(t * state.fps));
      const file = resolve(root, `hero${suffix}-${t}.png`);
      await page.screenshot({ path: file });
      console.log(file);
    }
  } else {
    const started = Date.now();
    for (let frame = 0; frame < state.frames; frame++) {
      await page.evaluate((i) => window.readmeHero.show(i), frame);
      await page.screenshot({ path: join(dir, `${String(frame).padStart(4, '0')}.png`) });
      if (frame % 60 === 59) console.log(`frame ${frame + 1}/${state.frames}  ${((frame + 1) / ((Date.now() - started) / 1000)).toFixed(1)} frames/s`);
    }
    const input = ['-framerate', String(state.fps), '-i', join(dir, '%04d.png')];
    const mp4 = join(out, `hero${suffix}.mp4`);
    ffmpeg(...input, '-c:v', 'libx264', '-preset', 'slow', '-crf', '24', '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-r', String(state.fps), '-movflags', '+faststart', mp4);
    console.log(`${mp4}  ${kb(mp4)}`);
    const webp = join(out, `hero${suffix}.webp`);
    // Every other frame: 30 fps keeps the inline WebP near 10 MB (60 fps would be twice that).
    ffmpeg(...input, '-vf', `fps=${option('webp-fps', '30')},scale=720:360:flags=lanczos`, '-c:v', 'libwebp', '-quality', option('quality', '50'), '-compression_level', '6', '-preset', 'picture', '-loop', '0', webp);
    console.log(`${webp}  ${kb(webp)}`);
    if (banner) {
      const png = join(out, 'hero-social.png');
      // Frame 0 is the bare ground before anything grows: take a summer frame instead.
      const social = String(Math.round(SOCIAL_AT * state.fps)).padStart(4, '0');
      ffmpeg('-i', join(dir, `${social}.png`), '-frames:v', '1', '-update', '1', png);
      console.log(`${png}  ${kb(png)}`);
    }
    console.log(`${state.frames} frames in ${((Date.now() - started) / 1000).toFixed(0)} s`);
  }
  await page.close();
} catch (error) {
  failed = true;
  console.error(error instanceof Error ? error.message : error);
} finally {
  rmSync(dir, { recursive: true, force: true });
  await browser.close();
  await server.close();
}
process.exit(failed ? 1 : 0);
