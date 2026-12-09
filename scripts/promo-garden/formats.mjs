// Output formats of the garden promo video (capture.mjs --format): plain JS so the Node capture script can
// import it; unit tested in test/promo-garden-timeline.test.ts.

/**
 * The resolutions the garden video is rendered at, with the default output file of each (in docs/promo/,
 * where Git LFS tracks the MP4s; see .gitattributes). All at 60 fps, H.264 High, yuv420p, AAC-free (no audio).
 * x: 16:9 Full HD (X / Twitter, also YouTube and the website);
 * instagram: 9:16 (Reels and Stories, 1080x1920);
 * linkedin: 1:1 square (fills the most of the LinkedIn feed on both phone and desktop).
 * @type {Readonly<Record<'x' | 'instagram' | 'linkedin', { width: number; height: number; out: string }>>}
 */
export const FORMATS = Object.freeze({
  x: { width: 1920, height: 1080, out: 'docs/promo/garden-x.mp4' },
  instagram: { width: 1080, height: 1920, out: 'docs/promo/garden-instagram.mp4' },
  linkedin: { width: 1080, height: 1080, out: 'docs/promo/garden-linkedin.mp4' },
});

/**
 * The format names of a --format value: one name, a comma separated list or 'all' (x when absent).
 * @param {string | undefined} value
 * @returns {('x' | 'instagram' | 'linkedin')[]}
 */
export function parseFormats(value) {
  const names = Object.keys(FORMATS);
  if (value === undefined) return ['x'];
  if (value === 'all') return /** @type {any} */ (names);
  return value.split(',').map((name) => {
    if (!names.includes(name)) throw new Error(`Unknown format ${name}: use ${names.join(', ')} or all`);
    return /** @type {any} */ (name);
  });
}
