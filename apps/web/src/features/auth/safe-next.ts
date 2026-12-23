/** Accepts only paths inside this site, so a link cannot send the user to another website after login. */
export function safeNext(next: string | undefined): string | null {
  if (!next?.startsWith('/')) return null;
  const base = 'http://internal';
  const url = URL.canParse(next, base) ? new URL(next, base) : null;
  return url?.origin === base ? url.pathname + url.search : null;
}

/** Keeps the page to return to when the user switches between login and registration. */
export function withNext(path: string, next: string | null): string {
  return next ? `${path}?next=${encodeURIComponent(next)}` : path;
}
