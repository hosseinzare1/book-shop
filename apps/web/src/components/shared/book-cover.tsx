import { BookOpen } from 'lucide-react';

/** A small book cover from Open Library, or an icon when the book has none. */
export function BookCover({ url }: { url: string | null }) {
  return (
    <span className="bg-muted text-muted-foreground flex h-14 w-10 shrink-0 items-center justify-center overflow-hidden rounded-sm border">
      {url ? (
        // The title is next to the cover, so the image needs no text of its own.
        // eslint-disable-next-line @next/next/no-img-element -- already small; no need for Next's image server
        <img src={url} alt="" loading="lazy" className="size-full object-cover" />
      ) : (
        <BookOpen className="size-4" aria-hidden />
      )}
    </span>
  );
}
