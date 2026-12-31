import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { AuthLayout } from '@/features/auth/auth-layout';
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
    <AuthLayout title={fa.login.title} description={fa.login.description}>
      <LoginForm next={target} />
      <p className="text-muted-foreground mt-6 text-center text-sm">
        {fa.login.noAccount}{' '}
        <Link className="text-primary font-semibold underline underline-offset-4" href={withNext('/register', target)}>
          {fa.login.goToRegister}
        </Link>
      </p>
    </AuthLayout>
  );
}
