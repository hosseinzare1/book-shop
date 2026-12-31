'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { TextField } from '@/components/form';
import { Button } from '@/components/ui/button';
import { applyFieldErrors, getErrorMessage, getFieldErrorMessage } from '@/lib/problem';
import { fa } from '@/messages/fa';
import { useChangePassword } from './queries';

const t = fa.account.profile;
const required = getFieldErrorMessage('required');
const tooLong = getFieldErrorMessage('too_long');

const schema = z.object({
  currentPassword: z.string().min(1, required).max(128, tooLong),
  newPassword: z.string().min(1, required).min(8, getFieldErrorMessage('too_short')).max(128, tooLong),
});

export function PasswordForm({ email }: { email: string }) {
  const change = useChangePassword(email);
  const form = useForm({ resolver: zodResolver(schema), defaultValues: { currentPassword: '', newPassword: '' } });

  const onSubmit = form.handleSubmit((values) =>
    change.mutate(values, {
      onSuccess: () => {
        form.reset();
        toast.success(t.passwordChanged);
      },
      onError: (error) => {
        if (!applyFieldErrors(error, form)) toast.error(getErrorMessage(error));
      },
    }),
  );

  return (
    <form method="post" noValidate className="bg-card space-y-5 rounded-3xl p-5 md:p-7" onSubmit={onSubmit}>
      <h2 className="font-display text-xl font-extrabold">{t.password}</h2>
      {/* Tells a password manager which account this password belongs to. */}
      <input type="email" name="email" autoComplete="username" value={email} readOnly hidden />
      <TextField
        control={form.control}
        name="currentPassword"
        label={t.currentPassword}
        type="password"
        dir="ltr"
        autoComplete="current-password"
      />
      <TextField
        control={form.control}
        name="newPassword"
        label={t.newPassword}
        description={t.passwordHint}
        type="password"
        dir="ltr"
        autoComplete="new-password"
      />
      <Button type="submit" disabled={change.isPending}>
        {t.password}
      </Button>
    </form>
  );
}
