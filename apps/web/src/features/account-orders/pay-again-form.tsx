'use client';

import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { CardPicker } from '@/features/checkout/card-picker';
import { testCards } from '@/features/checkout/test-cards';
import type { Money } from '@/lib/api/types';
import { formatMoney } from '@/lib/format';
import { fa } from '@/messages/fa';
import type { usePayOrder } from './queries';

const t = fa.account.order;

/** Pays the order that already exists, so it can never create a second one. */
export function PayAgainForm({ total, pay }: { total: Money; pay: ReturnType<typeof usePayOrder> }) {
  const form = useForm({ defaultValues: { cardNumber: testCards[0]!.number } });
  return (
    <form
      method="post"
      className="bg-card space-y-5 rounded-3xl p-5 md:p-7"
      onSubmit={form.handleSubmit(({ cardNumber }) =>
        // Awaited, so the message also appears when this form is gone after the payment.
        pay.mutateAsync(cardNumber).then(() => toast.success(t.paid), () => undefined),
      )}
    >
      <h2 className="font-display text-xl font-extrabold">{t.payAgain}</h2>
      <p className="text-sm">{t.payAgainHint}</p>
      <fieldset disabled={pay.isPending} className="space-y-4">
        <legend className="sr-only">{t.payment}</legend>
        <CardPicker field={form.register('cardNumber')} />
      </fieldset>
      <Button type="submit" size="lg" className="w-full" disabled={pay.isPending}>
        {pay.isPending ? fa.shop.checkout.submitting : `${t.payAgain} (${formatMoney(total)})`}
      </Button>
    </form>
  );
}
