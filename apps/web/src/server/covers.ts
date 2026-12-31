import { randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { COVER_FILE } from '../lib/cover-url';

/**
 * Book covers from Open Library, kept on this server's disk (ADR-0021). Open Library needs 1 to 5
 * seconds for a cover, so only the first visitor of a cover waits, and the browser never calls it.
 */
const TIMEOUT_MS = 12_000;
const MAX_REDIRECTS = 4;
const MAX_BYTES = 2_000_000;
/** Three times the catalog in both sizes. Above it covers still work, but new ones are not kept. */
const MAX_FILES = 2_000;

export type Cover = { status: 'ok'; image: Buffer } | { status: 'missing' } | { status: 'failed' };

const cacheDir = () => path.join(/* turbopackIgnore: true */ process.cwd(), '.next/cache/covers');
/** Downloads that are running now, so several visitors of one cover share one download. */
const loading = new Map<string, Promise<Cover>>();

/** `file` is e.g. "8783945-M.jpg". */
export async function getCover(file: string): Promise<Cover> {
  // Also keeps every other path out of the file name and the address below.
  if (!COVER_FILE.test(file)) return { status: 'missing' };
  const saved = await readFile(path.join(cacheDir(), file)).catch(() => null);
  if (saved) return { status: 'ok', image: saved };

  let download = loading.get(file);
  if (!download) {
    download = fetchAndSave(file).finally(() => loading.delete(file));
    loading.set(file, download);
  }
  return download;
}

async function fetchAndSave(file: string): Promise<Cover> {
  const cover = await fetchCover(file).catch((): Cover => ({ status: 'failed' }));
  // A full or read-only disk must not break the page.
  if (cover.status === 'ok') await save(file, cover.image).catch(() => undefined);
  return cover;
}

async function fetchCover(file: string): Promise<Cover> {
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  // Without `default=false` Open Library answers an unknown cover with an empty picture.
  let url = new URL(`https://covers.openlibrary.org/b/id/${file}?default=false`);
  for (let step = 0; step <= MAX_REDIRECTS; step++) {
    const response = await fetch(url, { signal, redirect: 'manual', cache: 'no-store' });
    const location = response.headers.get('location');
    if (response.status >= 300 && response.status < 400 && location) {
      url = new URL(location, url);
      if (!isTrusted(url)) return { status: 'failed' };
      continue;
    }
    if (response.status === 404) return { status: 'missing' };
    if (!response.ok || !response.headers.get('content-type')?.startsWith('image/jpeg')) return { status: 'failed' };
    if (Number(response.headers.get('content-length') ?? 0) > MAX_BYTES) return { status: 'failed' };
    const image = Buffer.from(await response.arrayBuffer());
    return image.length > 0 && image.length <= MAX_BYTES ? { status: 'ok', image } : { status: 'failed' };
  }
  return { status: 'failed' };
}

/** Open Library keeps its covers on the Internet Archive and redirects there. Nowhere else is followed. */
function isTrusted({ protocol, hostname }: URL): boolean {
  return protocol === 'https:' && ['openlibrary.org', 'archive.org'].some((d) => hostname === d || hostname.endsWith(`.${d}`));
}

async function save(file: string, image: Buffer): Promise<void> {
  const dir = cacheDir();
  await mkdir(dir, { recursive: true });
  if ((await readdir(dir)).length >= MAX_FILES) return;
  // Rename at the end, so nobody reads a half-written picture.
  const temporary = path.join(dir, `${randomUUID()}.tmp`);
  await writeFile(temporary, image);
  await rename(temporary, path.join(dir, file));
}
