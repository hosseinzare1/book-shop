'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { TextField } from '@/components/form';
import { ErrorState, LoadingState } from '@/components/shared/states';
import { Button } from '@/components/ui/button';
import { useCart } from '@/features/cart/cart-store';
import { EmptyCart } from '@/features/cart/cart-view';
import { useCartLines } from '@/features/cart/use-cart-lines';
import { formatMoney, formatNumber } from '@/lib/format';
import { applyFieldErrors, getErrorMessage } from '@/lib/problem';
import { fa } from '@/messages/fa';
import { afterFailure, nextAttempt, sendAttempt, type Attempt } from './attempt';
import { checkoutSchema, toOrderInput } from './checkout-schema';
import { testCards } from './test-cards';

const t = fa.shop.checkout;

export function Checkout({ userName }: { userName: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const cart = useCartLines();
  const clearCart = useCart((state) => state.clear);
  const [last, setLast] = useState<Attempt | null>(null);

  const form = useForm({
    resolver: zodResolver(checkoutSchema),
    defaultValues: {
      recipientName: userName,
      phone: '',
      province: '',
      city: '',
      line1: '',
      line2: '',
      postalCode: '',
      cardNumber: testCards[0]!.number,
    },
  });

  const mutation = useMutation({
    mutationFn: sendAttempt,
    onSuccess: (order) => {
      clearCart();
      router.replace(`/checkout/confirmation/${order.id}`);
    },
    onError: (error, attempt) => {
      setLast(afterFailure(attempt, error));
      applyFieldErrors(
        error,
        form,
        Object.fromEntries(addressFields.map((name) => [`shippingAddress.${name}`, name])),
      );
      // The stock or a price may have changed.
      void queryClient.invalidateQueries({ queryKey: ['book'] });
    },
  });

  // Checked first: the cart is already empty while the confirmation page loads.
  if (mutation.isSuccess || cart.isPending) return <LoadingState />;
  if (cart.lines.length === 0) return <EmptyCart />;
  if (cart.error && !last) return <ErrorState error={cart.error} onRetry={cart.refetch} />;

  const uncertain = Boolean(last?.uncertain);
  const locked = mutation.isPending || uncertain;
  // A saved order must stay payable: its last copy may be the one this customer is buying.
  const canSubmit = cart.canBuy || Boolean(last);

  return (
    <form
      method="post"
      noValidate
      className="grid items-start gap-6 md:grid-cols-[1fr_20rem]"
      onSubmit={(event) => {
        // The fields are locked while the result is unknown, so there is nothing to validate.
        if (last?.uncertain) {
          event.preventDefault();
          mutation.mutate(last);
          return;
        }
        void form.handleSubmit((values) => mutation.mutate(nextAttempt(last, toOrderInput(values, cart.lines))))(event);
      }}
    >
      <div className="space-y-6">
        <fieldset disabled={locked} className="bg-card space-y-4 rounded-lg border p-4">
          <legend className="sr-only">{t.address}</legend>
          <h2 aria-hidden className="font-bold">{t.address}</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField control={form.control} name="recipientName" label={t.recipientName} autoComplete="name" />
            <TextField control={form.control} name="phone" label={t.phone} description={t.phoneHint} type="tel" dir="ltr" autoComplete="tel" />
            <TextField control={form.control} name="province" label={t.province} autoComplete="address-level1" />
            <TextField control={form.control} name="city" label={t.city} autoComplete="address-level2" />
          </div>
          <TextField control={form.control} name="line1" label={t.line1} autoComplete="address-line1" />
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField control={form.control} name="line2" label={t.line2} autoComplete="address-line2" />
            <TextField control={form.control} name="postalCode" label={t.postalCode} description={t.postalCodeHint} dir="ltr" autoComplete="postal-code" />
          </div>
        </fieldset>

        <fieldset disabled={locked} className="bg-card space-y-3 rounded-lg border p-4">
          <legend className="sr-only">{t.payment}</legend>
          <h2 aria-hidden className="font-bold">{t.payment}</h2>
          <p className="text-muted-foreground text-sm">{t.paymentHint}</p>
          {testCards.map((card) => (
            <label
              key={card.number}
              className="has-checked:border-primary has-checked:bg-accent flex cursor-pointer flex-wrap items-center gap-3 rounded-md border p-3 text-sm"
            >
              <input type="radio" value={card.number} className="accent-primary size-4" {...form.register('cardNumber')} />
              {card.label}
              <span className="text-muted-foreground ms-auto font-mono text-xs">
                <bdi>{card.number.replace(/(.{4})(?=.)/g, '$1 ')}</bdi>
              </span>
            </label>
          ))}
        </fieldset>
      </div>

      <section className="bg-card space-y-4 rounded-lg border p-4 md:sticky md:top-24">
        <h2 className="font-bold">{t.summary}</h2>
        <ul className="space-y-2 text-sm">
          {cart.lines.map(({ bookId, quantity, book }) => (
            <li key={bookId} className="flex justify-between gap-3">
              <span className="min-w-0">
                <bdi>{book?.title ?? fa.common.noValue}</bdi> × {formatNumber(quantity)}
              </span>
              {book && (
                <span className="shrink-0">
                  {formatMoney({ ...book.price, amountMinor: book.price.amountMinor * quantity })}
                </span>
              )}
            </li>
          ))}
        </ul>
        <p className="flex justify-between gap-2 border-t pt-3 font-bold">
          <span>{fa.shop.cart.total}</span>
          <span>{formatMoney(cart.total)}</span>
        </p>

        {mutation.error && (
          <div role="alert" className="border-destructive/40 bg-destructive/5 space-y-1 rounded-md border p-3 text-sm">
            <p className="text-destructive font-medium">{getErrorMessage(mutation.error)}</p>
            {uncertain ? <p>{t.uncertain}</p> : last?.orderId && <p>{t.orderSaved}</p>}
          </div>
        )}
        {!canSubmit && (
          <p role="alert" className="text-sm">
            {t.fixCart}{' '}
            <Link href="/cart" className="text-primary hover:underline">{t.backToCart}</Link>
          </p>
        )}
        <Button type="submit" className="w-full" disabled={mutation.isPending || !canSubmit}>
          {mutation.isPending ? t.submitting : uncertain ? t.checkAgain : last?.orderId ? t.payAgain : t.submit}
        </Button>
      </section>
    </form>
  );
}

const addressFields = ['recipientName', 'phone', 'province', 'city', 'line1', 'line2', 'postalCode'] as const;
