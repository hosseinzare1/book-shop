import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { verifyAccessToken, type Session } from './access-token';
import { ACCESS_COOKIE } from './cookies';

export type { Session } from './access-token';

/** The signed-in user, or null. For Server Components and Route Handlers. */
export async function getSession(): Promise<Session | null> {
  return verifyAccessToken((await cookies()).get(ACCESS_COOKIE)?.value);
}

/** Use in every admin layout or page that runs on the server. */
export async function requireAdmin(): Promise<Session> {
  const session = await getSession();
  if (!session) redirect('/login');
  if (session.role !== 'admin') redirect('/forbidden');
  return session;
}
