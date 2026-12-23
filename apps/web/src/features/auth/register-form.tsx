'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { TextField } from '@/components/form';
import { Button } from '@/components/ui/button';
import { ApiError, applyFieldErrors, getErrorMessage, getFieldErrorMessage } from '@/lib/problem';
import { fa } from '@/messages/fa';
import { register } from './auth-api';

const required = getFieldErrorMessage('required');
const tooShort = getFieldErrorMessage('too_short');
const tooLong = getFieldErrorMessage('too_long');

const schema = z.object({
  fullName: z.string().trim().min(1, required).min(2, tooShort).max(100, tooLong),
  email: z.string().trim().min(1, required).max(254, tooLong).pipe(z.email(getFieldErrorMessage('invalid_format'))),
  password: z.string().min(1, required).min(8, tooShort).max(128, tooLong),
});

export function RegisterForm({ next }: { next: string | null }) {
  const form = useForm({ resolver: zodResolver(schema), defaultValues: { fullName: '', email: '', password: '' } });

  const mutation = useMutation({
    mutationFn: register,
    // A full page load, like after a login.
    onSuccess: () => window.location.assign(next ?? '/'),
    onError: (error) => {
      if (error instanceof ApiError && error.slug === 'email-taken') {
        form.setError('email', { type: 'server', message: getErrorMessage(error) });
      } else if (!applyFieldErrors(error, form)) {
        toast.error(getErrorMessage(error));
      }
    },
  });

  return (
    <form method="post" noValidate className="space-y-5" onSubmit={form.handleSubmit((values) => mutation.mutate(values))}>
      <TextField control={form.control} name="fullName" label={fa.register.fullName} autoComplete="name" />
      <TextField control={form.control} name="email" label={fa.login.email} type="email" dir="ltr" autoComplete="username" />
      <TextField
        control={form.control}
        name="password"
        label={fa.login.password}
        description={fa.register.passwordHint}
        type="password"
        dir="ltr"
        autoComplete="new-password"
      />
      <Button type="submit" className="w-full" disabled={mutation.isPending || mutation.isSuccess}>
        {fa.register.submit}
      </Button>
    </form>
  );
}
