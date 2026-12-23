import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { RegisterForm } from '@/features/auth/register-form';
import { safeNext, withNext } from '@/features/auth/safe-next';
import { fa } from '@/messages/fa';
import { getSession } from '@/server/auth/session';

export const metadata: Metadata = { title: fa.register.submit };

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const { next } = await searchParams;
  const target = safeNext(Array.isArray(next) ? next[0] : next);
  if (await getSession()) redirect(target ?? '/');

  return (
    <main className="flex min-h-dvh items-center justify-center p-4">
      <div className="bg-card w-full max-w-sm rounded-xl border p-6 shadow-sm">
        <h1 className="text-xl font-bold">{fa.register.title}</h1>
        <p className="text-muted-foreground mt-1 mb-6 text-sm">{fa.register.description}</p>
        <RegisterForm next={target} />
        <p className="text-muted-foreground mt-5 text-center text-sm">
          {fa.register.haveAccount}{' '}
          <Link className="text-primary hover:underline" href={withNext('/login', target)}>
            {fa.register.goToLogin}
          </Link>
        </p>
      </div>
    </main>
  );
}
