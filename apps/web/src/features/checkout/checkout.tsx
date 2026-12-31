'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { BookCover } from '@/components/shared/book-cover';
import { ErrorState, LoadingState } from '@/components/shared/states';
import { Button } from '@/components/ui/button';
import { AddressFields } from '@/features/addresses/address-fields';
import { addressFieldNames, emptyAddress, toAddressForm } from '@/features/addresses/address-schema';
import { SavedAddressSelect } from '@/features/addresses/saved-address-select';
import { useCart } from '@/features/cart/cart-store';
import { EmptyCart } from '@/features/cart/cart-view';
import { useCartLines } from '@/features/cart/use-cart-lines';
import type { Address } from '@/lib/api/types';
import { formatMoney, formatNumber } from '@/lib/format';
import { applyFieldErrors, getErrorMessage } from '@/lib/problem';
import { fa } from '@/messages/fa';
import { afterFailure, nextAttempt, sendAttempt, type Attempt } from './attempt';
import { CardPicker } from './card-picker';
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
    defaultValues: { ...emptyAddress, recipientName: userName, cardNumber: testCards[0]!.number },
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
        Object.fromEntries(addressFieldNames.map((name) => [`shippingAddress.${name}`, name])),
      );
      // The stock or a price may have changed.
      void queryClient.invalidateQueries({ queryKey: ['book'] });
    },
  });

  function fillAddress(address: Address) {
    const values = toAddressForm(address);
    // Validate too, so the errors of the replaced values disappear.
    for (const name of addressFieldNames) form.setValue(name, values[name], { shouldValidate: true });
  }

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
      className="grid items-start gap-4 lg:grid-cols-[1fr_24rem]"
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
      <div className="space-y-4">
        <fieldset disabled={locked} className="bg-card space-y-5 rounded-3xl p-5 md:p-7">
          <legend className="sr-only">{t.address}</legend>
          <StepTitle number={1}>{t.address}</StepTitle>
          <SavedAddressSelect onSelect={fillAddress} />
          <AddressFields control={form.control} />
        </fieldset>

        <fieldset disabled={locked} className="bg-card space-y-5 rounded-3xl p-5 md:p-7">
          <legend className="sr-only">{t.payment}</legend>
          <StepTitle number={2}>{t.payment}</StepTitle>
          <CardPicker field={form.register('cardNumber')} />
        </fieldset>
      </div>

      <section className="bg-card space-y-5 rounded-3xl p-5 md:p-7 lg:sticky lg:top-24">
        <div className="flex items-center justify-between gap-3">
          <StepTitle number={3}>{t.summary}</StepTitle>
          <Button asChild variant="link" size="sm" className="px-0">
            <Link href="/cart">{t.editCart}</Link>
          </Button>
        </div>
        <ul className="max-h-80 space-y-3 overflow-y-auto text-sm">
          {cart.lines.map(({ bookId, quantity, book }) => (
            <li key={bookId} className="flex items-center gap-3">
              <BookCover url={book?.coverUrl ?? null} title={book?.title} className="w-11" />
              <span className="min-w-0 flex-1">
                <bdi className="line-clamp-2 font-bold">{book?.title ?? fa.common.noValue}</bdi>
                <span className="text-muted-foreground">
                  {fa.shop.cart.quantity}: {formatNumber(quantity)}
                </span>
              </span>
              {book && (
                <span className="shrink-0 font-bold">
                  {formatMoney({ ...book.price, amountMinor: book.price.amountMinor * quantity })}
                </span>
              )}
            </li>
          ))}
        </ul>
        <p className="flex justify-between gap-2 border-t pt-4 text-lg font-extrabold">
          <span>{fa.shop.cart.total}</span>
          <span>{formatMoney(cart.total)}</span>
        </p>

        {mutation.error && (
          <div role="alert" className="border-destructive/40 bg-destructive/5 space-y-1 rounded-2xl border p-4 text-sm">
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
        <Button type="submit" size="lg" className="w-full" disabled={mutation.isPending || !canSubmit}>
          {mutation.isPending ? t.submitting : uncertain ? t.checkAgain : last?.orderId ? t.payAgain : t.submit}
        </Button>
      </section>
    </form>
  );
}

function StepTitle({ number, children }: { number: number; children: ReactNode }) {
  return (
    <h2 className="font-display flex items-center gap-3 text-xl font-extrabold">
      <span aria-hidden className="bg-primary text-primary-foreground flex size-9 items-center justify-center rounded-xl text-base">
        {formatNumber(number)}
      </span>
      {children}
    </h2>
  );
}
