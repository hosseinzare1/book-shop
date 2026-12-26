import type { UseFormRegisterReturn } from 'react-hook-form';
import { fa } from '@/messages/fa';
import { testCards } from './test-cards';

/** The test cards as radio buttons. Pass `form.register('cardNumber')` as `field`. */
export function CardPicker({ field }: { field: UseFormRegisterReturn }) {
  return (
    <>
      <p className="text-muted-foreground text-sm">{fa.shop.checkout.paymentHint}</p>
      {testCards.map((card) => (
        <label
          key={card.number}
          className="has-checked:border-primary has-checked:bg-accent flex cursor-pointer flex-wrap items-center gap-3 rounded-md border p-3 text-sm"
        >
          <input type="radio" value={card.number} className="accent-primary size-4" {...field} />
          {card.label}
          <span className="text-muted-foreground ms-auto font-mono text-xs">
            <bdi>{card.number.replace(/(.{4})(?=.)/g, '$1 ')}</bdi>
          </span>
        </label>
      ))}
    </>
  );
}
