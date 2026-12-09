// Downloads the temporary props of the garden promo video (assets.mjs) from Polyfork into
// scripts/promo-garden/assets/ and writes their CC BY 4.0 credit lines to CREDITS.md.
//   node scripts/promo-garden/fetch-assets.mjs           # only what is missing
//   node scripts/promo-garden/fetch-assets.mjs --force   # everything again
/* global fetch, process, console, Buffer */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { ASSETS, assetPath } from './assets.mjs';

const root = resolve(import.meta.dirname, '../..');
const force = process.argv.includes('--force');

/** Downloads every missing asset; resolves with the credit lines (fetched only when something was downloaded). */
export async function fetchAssets({ force: again = false } = {}) {
  const missing = Object.entries(ASSETS).filter(([name]) => again || !existsSync(resolve(root, assetPath(name))));
  if (missing.length === 0) return false;
  const credits = [];
  for (const [name, id] of Object.entries(ASSETS)) {
    const meta = await (await fetch(`https://polyfork.dev/api/assets/${id}`)).json();
    credits.push(`- ${meta.credit ?? `${meta.title} by Polyfork (https://polyfork.dev/asset/${id}), CC BY 4.0`}`);
    if (!missing.some(([n]) => n === name)) continue;
    const url = meta.download?.glb ?? `https://polyfork.dev/cdn/${id}.glb`;
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url}: ${response.status}`);
    const file = resolve(root, assetPath(name));
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, Buffer.from(await response.arrayBuffer()));
    console.log(`${name}: ${id}`);
  }
  writeFileSync(
    resolve(import.meta.dirname, 'CREDITS.md'),
    `# Credits\n\nThe props of the garden promo video are temporary stand-ins: free low-poly models from\n[Polyfork](https://polyfork.dev), used under CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/).\nThey are downloaded at capture time (\`node scripts/promo-garden/fetch-assets.mjs\`), not stored in the repository.\n\n${credits.join('\n')}\n`,
  );
  return true;
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) {
  await fetchAssets({ force });
}
