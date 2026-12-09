// Turns the bench results (run.mjs --out results.json) into the README's frame-time chart:
// node scripts/performance/chart.mjs results.json docs/images/performance.svg
/* global process, console */
import { readFileSync, writeFileSync } from 'node:fs';

const [input, output] = process.argv.slice(2);
const parsed = JSON.parse(readFileSync(input, "utf8"));
const results = Array.isArray(parsed) ? parsed : parsed.results;
const find = (query) => results.find((r) => r.query === query && r.frameTime);

const SERIES = [
  { key: 'lod=0&anim=none', label: 'all trees in full (no lod)', color: '#c8b8a6' },
  { key: 'lod=1&anim=none', label: 'lod + Impostors', color: '#3f7d3a' },
  { key: 'lod=1&anim=season', label: 'lod + Seasons every frame', color: '#d98c2b' },
  { key: 'lod=1&anim=grow', label: 'lod + Growth and Seasons every frame', color: '#3d85c6' },
];
const COUNTS = [1000, 5000, 10000, 25000, 50000, 100000];
const MAX = 50; // ms at the right edge; longer bars are clipped and labelled

const W = 760, left = 88, right = 24, top = 92, bar = 9, gap = 2, groupGap = 14;
const plot = W - left - right;
const x = (ms) => left + (Math.min(ms, MAX) / MAX) * plot;
const rows = COUNTS.map((n) => ({ n, bars: SERIES.map((s) => ({ ...s, r: find(`scene=forest&count=${n}&${s.key}`) })).filter((b) => b.r) }));
const H = top + rows.reduce((h, row) => h + row.bars.length * (bar + gap) + groupGap, 0) + 24;

const out = [];
out.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="12">`);
out.push(`<rect width="${W}" height="${H}" rx="8" fill="#ffffff"/>`);
out.push(`<text x="16" y="24" font-size="15" font-weight="600" fill="#1f2d1f">Frame time of a realistic oak Forest (ms, lower is better)</text>`);
out.push(`<text x="16" y="42" fill="#6b776b">RTX 2080 · 1920 × 1080 · 4 Variants · Chromium WebGPU · average of 120 frames</text>`);
// Legend
let lx = 16;
for (const s of SERIES) {
  out.push(`<rect x="${lx}" y="54" width="10" height="10" rx="2" fill="${s.color}"/><text x="${lx + 14}" y="63" fill="#33402f">${s.label}</text>`);
  lx += 26 + s.label.length * 6.3;
}
// Budget lines
for (const [ms, label] of [[16.7, '60 fps'], [33.3, '30 fps']]) {
  out.push(`<line x1="${x(ms)}" y1="${top - 4}" x2="${x(ms)}" y2="${H - 22}" stroke="#9aa79a" stroke-dasharray="3 3"/>`);
  out.push(`<text x="${x(ms)}" y="${top - 8}" text-anchor="middle" fill="#6b776b" font-size="11">${label}</text>`);
}
for (const ms of [0, 10, 20, 30, 40, 50]) out.push(`<text x="${x(ms)}" y="${H - 8}" text-anchor="middle" fill="#9aa79a" font-size="10">${ms}</text>`);
let y = top;
for (const row of rows) {
  const height = row.bars.length * (bar + gap);
  out.push(`<text x="${left - 10}" y="${y + height / 2 + 4}" text-anchor="end" font-weight="600" fill="#1f2d1f">${row.n.toLocaleString('en')}</text>`);
  for (const b of row.bars) {
    const ms = b.r.frameTime.average;
    out.push(`<rect x="${left}" y="${y}" width="${Math.max(1, x(ms) - left)}" height="${bar}" rx="2" fill="${b.color}"/>`);
    const text = ms > MAX ? `${Math.round(ms)} ms ▸` : `${ms.toFixed(1)}`;
    const inside = ms > MAX;
    out.push(`<text x="${inside ? x(ms) - 4 : x(ms) + 4}" y="${y + bar - 1}" font-size="10" ${inside ? 'text-anchor="end" fill="#fff"' : 'fill="#33402f"'}>${text}</text>`);
    y += bar + gap;
  }
  y += groupGap;
}
out.push(`<text x="${left - 10}" y="${H - 8}" text-anchor="end" fill="#6b776b" font-size="10">trees · ms</text>`);
out.push('</svg>');
writeFileSync(output, out.join('\n') + '\n');
console.log(`wrote ${output} (${rows.length} rows)`);
