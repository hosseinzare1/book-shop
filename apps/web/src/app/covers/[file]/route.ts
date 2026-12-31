import { getCover } from '@/server/covers';

/** GET /covers/8783945-M.jpg. When it fails, the page keeps showing the drawn cover of <BookCover>. */
export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }): Promise<Response> {
  const cover = await getCover((await params).file);
  if (cover.status === 'ok') {
    return new Response(new Uint8Array(cover.image), {
      // The picture behind a cover number never changes.
      headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=31536000, immutable' },
    });
  }
  return cover.status === 'missing'
    ? new Response(null, { status: 404, headers: { 'Cache-Control': 'public, max-age=3600' } })
    : new Response(null, { status: 502, headers: { 'Cache-Control': 'no-store' } });
}
