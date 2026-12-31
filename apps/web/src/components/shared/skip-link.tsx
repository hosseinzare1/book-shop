import { fa } from '@/messages/fa';

/** The id of the page's <main>. It needs `tabIndex={-1}`, so that it can take the focus. */
export const CONTENT_ID = 'content';

/** The first stop of the Tab key: jumps over the menu. Hidden until it has the focus. */
export function SkipLink() {
  return (
    <a
      href={`#${CONTENT_ID}`}
      className="bg-foreground text-background sr-only z-50 rounded-xl px-5 py-3 font-semibold focus:not-sr-only focus:fixed focus:start-4 focus:top-4"
    >
      {fa.common.actions.skipToContent}
    </a>
  );
}
