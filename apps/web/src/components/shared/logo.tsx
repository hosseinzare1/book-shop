import { fa } from '@/messages/fa';

/** The shop's name with its mark, two open pages. The same drawing is app/icon.svg. */
export function Logo() {
  return (
    <span className="flex items-center gap-2.5">
      <svg viewBox="0 0 48 48" className="size-9 shrink-0" aria-hidden>
        <rect width="48" height="48" rx="14" fill="var(--color-primary)" />
        <path fill="var(--color-highlight)" d="M23 16.5c-3.6-2.7-7.8-3.7-13-3.500v19.500c5.2-.2 9.4.8 13 3.500z" />
        <path fill="#fff" d="M25 16.5c3.6-2.7 7.8-3.7 13-3.500v19.500c-5.2-.2-9.4.8-13 3.500z" />
      </svg>
      <span className="font-display text-2xl leading-none font-black">{fa.common.appName}</span>
    </span>
  );
}
