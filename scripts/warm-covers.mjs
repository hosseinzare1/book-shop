#!/usr/bin/env node
/**
 * Asks the web app for every book cover once, so it has them on disk before the first visitor comes
 * (ADR-0021). Safe to repeat: covers that are already there cost nothing.
 *
 *   node scripts/warm-covers.mjs [address]     default: http://localhost:$GATEWAY_PORT or 8000
 */
const base = process.argv[2] ?? `http://localhost:${process.env.GATEWAY_PORT ?? 8000}`;
const PARALLEL = 8;

const files = new Set();
for (let page = 1, total = Infinity; (page - 1) * 100 < total; page++) {
  const response = await fetch(`${base}/bff/api/books?limit=100&page=${page}`);
  if (!response.ok) throw new Error(`GET /bff/api/books answered ${response.status}`);
  const body = await response.json();
  total = body.total;
  for (const { coverUrl } of body.items) {
    const id = /covers\.openlibrary\.org\/b\/id\/(\d+)-/.exec(coverUrl ?? '')?.[1];
    if (id) files.add(`${id}-L.jpg`).add(`${id}-M.jpg`);
  }
}

const queue = [...files];
const failed = [];
let done = 0;
async function worker() {
  for (let file = queue.shift(); file; file = queue.shift()) {
    const ok = await fetch(`${base}/covers/${file}`)
      .then(async (response) => (await response.arrayBuffer(), response.ok))
      .catch(() => false);
    if (!ok) failed.push(file);
    if (++done % 50 === 0) console.log(`${done} of ${files.size}`);
  }
}
await Promise.all(Array.from({ length: PARALLEL }, worker));

console.log(`${files.size - failed.length} of ${files.size} covers are ready`);
if (failed.length > 0) console.log(`Not available now (the page shows a drawn cover instead): ${failed.join(', ')}`);
// Some missing covers are normal. None at all means that something is wrong.
if (failed.length === files.size) process.exitCode = 1;
