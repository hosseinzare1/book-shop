import { coverSrc, type CoverSize } from '@/lib/cover-url';
import { cn } from '@/lib/utils';

/** Colours of the drawn covers. White text is readable on all of them. */
const colors = ['bg-[#2f3fee]', 'bg-[#b3261e]', 'bg-[#0c6b45]', 'bg-[#8a4a00]', 'bg-[#6b2fb3]', 'bg-[#14141f]'];

type BookCoverProps = { url: string | null; title?: string; size?: CoverSize; className?: string };

/**
 * A book cover. Under the picture is a drawn coloured cover with the title. It shows while the picture
 * loads, and stays when there is none or it fails. Small, unless `className` sets a width.
 */
export function BookCover({ url, title = '', size = 'M', className }: BookCoverProps) {
  // The same book always gets the same colour.
  const color = [...(title || url || '')].reduce((hash, char) => (hash * 31 + char.codePointAt(0)!) % 9973, 7) % colors.length;
  return (
    <span
      aria-hidden
      className={cn(
        'shadow-cover @container relative isolate block aspect-2/3 w-10 shrink-0 overflow-hidden rounded-[3px]',
        colors[color],
        className,
      )}
    >
      {/* The title is a CSS text: it is next to the cover anyway, so search and screen readers must not meet it twice. */}
      <span
        dir="ltr"
        data-title={title}
        className="font-display absolute inset-[7%] flex items-center justify-center overflow-hidden p-2 text-center text-[12cqw] leading-tight font-extrabold text-white before:line-clamp-5 @max-[5rem]:before:hidden before:content-[attr(data-title)]"
      />
      {url && (
        // No `alt`: a picture that is missing then draws nothing, and the drawn cover stays visible.
        // eslint-disable-next-line @next/next/no-img-element -- already small, and served from our own cache
        <img src={coverSrc(url, size)} alt="" loading="lazy" decoding="async" className="absolute inset-0 size-full object-cover" />
      )}
      {/* The fold next to the spine. */}
      <span className="absolute inset-y-0 left-0 w-[7%] bg-linear-to-r from-black/25 via-white/25 to-transparent" />
    </span>
  );
}
