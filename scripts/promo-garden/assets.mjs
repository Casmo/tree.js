// Temporary props of the garden promo video (scripts/promo-garden/main.ts): free low-poly models from
// Polyfork (https://polyfork.dev), CC BY 4.0. They are not part of the repository: `npm run promo-garden`
// downloads them into scripts/promo-garden/assets/ (git-ignored) with fetch-assets.mjs, which also
// writes the credit lines to scripts/promo-garden/CREDITS.md. Plain JS so the Node scripts can import it.

/**
 * Asset name (used in main.ts) -> Polyfork asset id. The GLB is https://polyfork.dev/cdn/<id>.glb.
 * @type {Readonly<Record<string, string>>}
 */
export const ASSETS = Object.freeze({
  ruin: 'ruined-nave-wall-43d9a0',
  pergola: 'pergola-bay-module-1ad452',
  fence: 'picket-fence-run-9310c1',
  lowWall: 'low-stone-wall-8a8ea3',
  lantern: 'lantern-post-f47665',
  bench: 'park-bench-3059dc',
  birdbath: 'garden-birdbath-9671de',
  well: 'stone-well-2b4717',
  rock: 'medium-rock-e08405',
  gardenRock: 'garden-rock-7f5d60',
  pathStone: 'round-path-stone-4130f3',
  grass: 'grass-tuft-5ccff0',
  fern: 'fern-plant-1559b8',
  toadstool: 'toadstool-257a4a',
});

/** Where the GLB of an asset is stored, relative to the repository root. */
export const assetPath = (/** @type {string} */ name) => `scripts/promo-garden/assets/${name}.glb`;
