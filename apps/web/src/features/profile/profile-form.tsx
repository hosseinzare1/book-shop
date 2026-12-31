'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { TextField } from '@/components/form';
import { Button } from '@/components/ui/button';
import { phoneSchema } from '@/features/addresses/address-schema';
import type { User } from '@/lib/api/types';
import { applyFieldErrors, getErrorMessage, getFieldErrorMessage } from '@/lib/problem';
import { fa } from '@/messages/fa';
import { useUpdateMe } from './queries';

const t = fa.account.profile;

const schema = z.object({
  fullName: z
    .string()
    .trim()
    .min(1, getFieldErrorMessage('required'))
    .min(2, getFieldErrorMessage('too_short'))
    .max(100, getFieldErrorMessage('too_long')),
  phone: z.string().trim().pipe(z.union([z.literal(''), phoneSchema], getFieldErrorMessage('invalid_format'))),
});

export function ProfileForm({ user }: { user: User }) {
  const update = useUpdateMe();
  const form = useForm({
    resolver: zodResolver(schema),
    defaultValues: { fullName: user.fullName, phone: user.phone ?? '' },
  });

  const onSubmit = form.handleSubmit(({ fullName, phone }) =>
    update.mutate(
      { fullName, phone: phone || null }, // null removes the phone
      {
        onSuccess: () => toast.success(t.saved),
        onError: (error) => {
          if (!applyFieldErrors(error, form)) toast.error(getErrorMessage(error));
        },
      },
    ),
  );

  return (
    <form method="post" noValidate className="bg-card space-y-5 rounded-3xl p-5 md:p-7" onSubmit={onSubmit}>
      <h2 className="font-display text-xl font-extrabold">{t.details}</h2>
      <p className="text-sm break-all">
        <span className="text-muted-foreground">{t.email}: </span>
        <bdi>{user.email}</bdi>
      </p>
      <TextField control={form.control} name="fullName" label={t.fullName} description={t.fullNameHint} autoComplete="name" />
      <TextField
        control={form.control}
        name="phone"
        label={t.phone}
        description={fa.shop.checkout.phoneHint}
        type="tel"
        dir="ltr"
        autoComplete="tel"
      />
      <Button type="submit" disabled={update.isPending}>
        {fa.common.actions.save}
      </Button>
    </form>
  );
}
