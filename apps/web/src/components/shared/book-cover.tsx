import { BookOpen } from 'lucide-react';
import { cn } from '@/lib/utils';

/** A book cover from Open Library, or an icon when the book has none. Small, unless `className` sets a size. */
export function BookCover({ url, className }: { url: string | null; className?: string }) {
  return (
    <span
      className={cn(
        'bg-muted text-muted-foreground flex h-14 w-10 shrink-0 items-center justify-center overflow-hidden rounded-sm border',
        className,
      )}
    >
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
