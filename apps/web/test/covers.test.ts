import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { GET } from '@/app/covers/[file]/route';
import { coverSrc } from '@/lib/cover-url';

let folder: string;
let upstream: ReturnType<typeof vi.fn<(url: URL) => Promise<Response>>>;
const get = (file: string) => GET(new Request('http://localhost/'), { params: Promise.resolve({ file }) });
const redirect = (location: string) => new Response(null, { status: 302, headers: { location } });
const jpeg = () => new Response('picture', { headers: { 'content-type': 'image/jpeg' } });

beforeEach(async () => {
  folder = await mkdtemp(path.join(tmpdir(), 'covers-'));
  vi.spyOn(process, 'cwd').mockReturnValue(folder);
  upstream = vi.fn(async (url: URL) =>
    url.hostname === 'covers.openlibrary.org' ? redirect('https://ia600.us.archive.org/1.jpg') : jpeg(),
  );
  vi.stubGlobal('fetch', upstream);
});
afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  await rm(folder, { recursive: true });
});

it('downloads a cover once, also for visitors at the same moment, and then serves it from disk', async () => {
  const [first, second] = await Promise.all([get('12-L.jpg'), get('12-L.jpg')]);
  expect([first.status, second.status]).toEqual([200, 200]);
  expect(first.headers.get('cache-control')).toContain('immutable');
  expect(await (await get('12-L.jpg')).text()).toBe('picture');
  expect(upstream).toHaveBeenCalledTimes(2); // Open Library and its redirect
  expect(await readdir(path.join(folder, '.next/cache/covers'))).toEqual(['12-L.jpg']);
});

it.each(['../secret', '12-X.jpg', '12-L.png', 'a-L.jpg', '12-L.jpg/..'])('refuses the name %s', async (file) => {
  expect((await get(file)).status).toBe(404);
  expect(upstream).not.toHaveBeenCalled();
});

it.each(['https://evil.example/1.jpg', 'http://archive.org/1.jpg', 'https://notarchive.org/1.jpg', 'https://127.0.0.1/'])(
  'does not follow a redirect to %s',
  async (location) => {
    upstream.mockResolvedValue(redirect(location));
    expect((await get('12-L.jpg')).status).toBe(502);
    expect(upstream).toHaveBeenCalledTimes(1);
  },
);

it('keeps nothing when the cover is missing, is no picture, or Open Library is down', async () => {
  upstream.mockResolvedValueOnce(new Response(null, { status: 404 }));
  expect((await get('12-L.jpg')).status).toBe(404);
  upstream.mockResolvedValueOnce(new Response('<html>', { headers: { 'content-type': 'text/html' } }));
  expect((await get('12-L.jpg')).status).toBe(502);
  upstream.mockRejectedValueOnce(new TypeError('fetch failed'));
  const failed = await get('12-L.jpg');
  expect([failed.status, failed.headers.get('cache-control')]).toEqual([502, 'no-store']);
  expect(await readdir(folder)).toEqual([]);
});

it('points Open Library covers at our server and leaves other addresses alone', () => {
  expect(coverSrc('https://covers.openlibrary.org/b/id/8783945-L.jpg', 'M')).toBe('/covers/8783945-M.jpg');
  expect(coverSrc('https://example.com/cover.jpg', 'M')).toBe('https://example.com/cover.jpg');
});
