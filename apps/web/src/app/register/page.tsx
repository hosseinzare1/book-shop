import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { AuthLayout } from '@/features/auth/auth-layout';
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
    <AuthLayout title={fa.register.title} description={fa.register.description}>
      <RegisterForm next={target} />
      <p className="text-muted-foreground mt-6 text-center text-sm">
        {fa.register.haveAccount}{' '}
        <Link className="text-primary font-semibold underline underline-offset-4" href={withNext('/login', target)}>
          {fa.register.goToLogin}
        </Link>
      </p>
    </AuthLayout>
  );
}
