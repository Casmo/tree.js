/* global AbortSignal, Buffer, console, fetch, process, URL */
// Downloads the reference photos posted as comments on a GitHub issue (uploaded or linked), for
// compare-reference.mjs. Only comments by the repository's owner, members and collaborators count: anyone
// can comment on a public issue. The photos are for looking at, not for the repository: keep outDir outside it.
//
//   node scripts/fetch-references.mjs <issue number> <outDir>
//
// Writes <outDir>/1.jpg, 2.png, ... and prints each file with its comment's text. Exits 1 when there is none.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const TRUSTED = ['OWNER', 'MEMBER', 'COLLABORATOR'];
const MAX_BYTES = 30e6;

/** The http(s) links in a comment: Markdown images and links, HTML images and bare addresses. */
export function linksIn(text) {
  const links = text.match(/https?:\/\/[^\s<>"'\]]+/g) ?? [];
  // A Markdown link's closing bracket and a sentence's full stop are not part of the address; brackets inside it are.
  const trimmed = links.map((link) => {
    let url = link.replace(/[.,;:!?]+$/, '');
    while (url.endsWith(')') && url.split(')').length > url.split('(').length) url = url.slice(0, -1).replace(/[.,;:!?]+$/, '');
    return url;
  });
  return [...new Set(trimmed)];
}

/** The file extension of an image, from its first bytes; undefined when it is not one a browser shows. */
export function imageType(bytes) {
  const ascii = (from, to) => Buffer.from(bytes.subarray(from, to)).toString('latin1');
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return 'jpg';
  if (ascii(1, 4) === 'PNG') return 'png';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'webp';
  if (ascii(4, 12) === 'ftypavif') return 'avif';
  if (ascii(0, 3) === 'GIF') return 'gif';
  return undefined;
}

async function main() {
  const [issue, outDir] = process.argv.slice(2);
  if (!/^\d+$/.test(issue ?? '') || !outDir) throw new Error('Usage: node scripts/fetch-references.mjs <issue number> <outDir>');
  // One JSON object per line: `--paginate` prints each page as it comes.
  const query = '.[] | {author_association, body}';
  const lines = execFileSync('gh', ['api', '--paginate', '-q', query, `repos/{owner}/{repo}/issues/${issue}/comments`], { encoding: 'utf8' });
  const comments = lines.split('\n').filter(Boolean).map((line) => JSON.parse(line)).filter((comment) => TRUSTED.includes(comment.author_association));
  mkdirSync(outDir, { recursive: true });
  let count = 0;
  for (const { body } of comments) {
    for (const url of linksIn(body)) {
      try {
        const response = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (reference photo download)' }, signal: AbortSignal.timeout(30_000) });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        if (Number(response.headers.get('content-length')) > MAX_BYTES) throw new Error('larger than 30 MB');
        const bytes = new Uint8Array(await response.arrayBuffer());
        const type = imageType(bytes);
        if (!type) throw new Error('a web page or an unknown image format, not a photo');
        const path = resolve(outDir, `${++count}.${type}`);
        writeFileSync(path, bytes);
        const words = body.replace(/!?\[[^\]]*\]\([^)]*\)|<img[^>]*>|https?:\/\/\S+/g, '').trim();
        console.log(`${path}  (${new URL(url).hostname})${words ? `\n  comment: ${words}` : ''}`);
      } catch (error) {
        console.log(`skipped ${url}: ${error.message}`);
      }
    }
  }
  if (count === 0) {
    console.log(`No photo on issue #${issue} yet.`);
    process.exitCode = 1;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
