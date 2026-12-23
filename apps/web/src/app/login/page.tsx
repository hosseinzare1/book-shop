import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { LoginForm } from '@/features/auth/login-form';
import { safeNext, withNext } from '@/features/auth/safe-next';
import { fa } from '@/messages/fa';
import { getSession } from '@/server/auth/session';

export const metadata: Metadata = { title: fa.login.submit };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const { next } = await searchParams;
  const target = safeNext(Array.isArray(next) ? next[0] : next);
  const session = await getSession();
  if (session) redirect(target ?? (session.role === 'admin' ? '/admin' : '/'));

  return (
    <main className="flex min-h-dvh items-center justify-center p-4">
      <div className="bg-card w-full max-w-sm rounded-xl border p-6 shadow-sm">
        <h1 className="text-xl font-bold">{fa.login.title}</h1>
        <p className="text-muted-foreground mt-1 mb-6 text-sm">{fa.login.description}</p>
        <LoginForm next={target} />
        <p className="text-muted-foreground mt-5 text-center text-sm">
          {fa.login.noAccount}{' '}
          <Link className="text-primary hover:underline" href={withNext('/register', target)}>
            {fa.login.goToRegister}
          </Link>
        </p>
      </div>
    </main>
  );
}
