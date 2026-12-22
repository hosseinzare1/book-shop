'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { TextField } from '@/components/form';
import { Button } from '@/components/ui/button';
import { applyFieldErrors, getErrorMessage, getFieldErrorMessage } from '@/lib/problem';
import { fa } from '@/messages/fa';
import { login } from './auth-api';

const schema = z.object({
  email: z.string().trim().min(1, getFieldErrorMessage('required')).pipe(z.email(getFieldErrorMessage('invalid_format'))),
  password: z.string().min(1, getFieldErrorMessage('required')),
});

export function LoginForm({ next }: { next: string | null }) {
  const form = useForm({ resolver: zodResolver(schema), defaultValues: { email: '', password: '' } });

  const mutation = useMutation({
    mutationFn: login,
    onSuccess: (user) => {
      // A full page load, so nothing from an earlier session stays in memory.
      window.location.assign(next ?? (user.role === 'admin' ? '/admin' : '/'));
    },
    onError: (error) => {
      if (!applyFieldErrors(error, form)) toast.error(getErrorMessage(error));
    },
  });

  return (
    // method="post": if JavaScript has not loaded yet, the password must not end up in the URL.
    <form method="post" noValidate className="space-y-5" onSubmit={form.handleSubmit((values) => mutation.mutate(values))}>
      <TextField control={form.control} name="email" label={fa.login.email} type="email" dir="ltr" autoComplete="username" />
      <TextField
        control={form.control}
        name="password"
        label={fa.login.password}
        type="password"
        dir="ltr"
        autoComplete="current-password"
      />
      <Button type="submit" className="w-full" disabled={mutation.isPending || mutation.isSuccess}>
        {fa.login.submit}
      </Button>
    </form>
  );
}
