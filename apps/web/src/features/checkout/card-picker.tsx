import { CircleCheck, CircleX, ServerCrash, Timer, WalletCards, type LucideIcon } from 'lucide-react';
import type { UseFormRegisterReturn } from 'react-hook-form';
import { cn } from '@/lib/utils';
import { fa } from '@/messages/fa';
import { testCards } from './test-cards';

/** In the order of `testCards`. */
const looks: [LucideIcon, string][] = [
  [CircleCheck, 'bg-mint'],
  [CircleX, 'bg-coral'],
  [WalletCards, 'bg-sun'],
  [ServerCrash, 'bg-lilac'],
  [Timer, 'bg-sky'],
];

/** The test cards as radio buttons. Pass `form.register('cardNumber')` as `field`. */
export function CardPicker({ field }: { field: UseFormRegisterReturn }) {
  return (
    <>
      <p className="text-muted-foreground text-sm">{fa.shop.checkout.paymentHint}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {testCards.map((card, index) => {
          const [Icon, color] = looks[index]!;
          return (
            <label
              key={card.number}
              className="has-checked:border-primary has-checked:bg-primary/5 has-focus-visible:ring-ring/50 hover:border-input flex cursor-pointer items-center gap-3 rounded-2xl border-2 p-3 text-sm transition-colors has-focus-visible:ring-[3px]"
            >
              <span className={cn('flex size-11 shrink-0 items-center justify-center rounded-xl', color)}>
                <Icon className="size-5" aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-bold">{card.label}</span>
                <bdi className="text-muted-foreground block font-mono text-xs">
                  {card.number.replace(/(.{4})(?=.)/g, '$1 ')}
                </bdi>
              </span>
              <input type="radio" value={card.number} className="accent-primary size-5" {...field} />
            </label>
          );
        })}
      </div>
    </>
  );
}
