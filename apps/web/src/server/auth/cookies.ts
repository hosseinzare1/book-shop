/**
 * Both tokens live in cookies that JavaScript cannot read (httpOnly).
 * `secure` works on http://localhost in Chrome, Edge and Firefox (not in Safari).
 */
export const ACCESS_COOKIE = 'bookshop_access';
export const REFRESH_COOKIE = 'bookshop_refresh';

export type TokenPair = { accessToken: string; refreshToken: string; expiresIn: number };

const REFRESH_MAX_AGE_SECONDS = 7 * 24 * 60 * 60; // User Service's refresh token lifetime
const attributes = { httpOnly: true, secure: true, sameSite: 'lax', path: '/' } as const;

type CookieOptions = typeof attributes & { maxAge: number };
type CookieWriter = { set(name: string, value: string, options: CookieOptions): unknown };

export function setTokenCookies(cookies: CookieWriter, tokens: TokenPair): void {
  cookies.set(ACCESS_COOKIE, tokens.accessToken, { ...attributes, maxAge: tokens.expiresIn });
  cookies.set(REFRESH_COOKIE, tokens.refreshToken, { ...attributes, maxAge: REFRESH_MAX_AGE_SECONDS });
}

export function clearTokenCookies(cookies: CookieWriter): void {
  cookies.set(ACCESS_COOKIE, '', { ...attributes, maxAge: 0 });
  cookies.set(REFRESH_COOKIE, '', { ...attributes, maxAge: 0 });
}
