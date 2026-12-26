import type { Control, FieldPath } from 'react-hook-form';
import { TextField } from '@/components/form';
import { fa } from '@/messages/fa';
import type { AddressFormValues } from './address-schema';

const t = fa.shop.checkout;

/** The fields of a postal address, for the checkout and the profile. */
export function AddressFields<T extends AddressFormValues>({ control }: { control: Control<T> }) {
  const field = (name: keyof AddressFormValues) => ({ control, name: name as FieldPath<T>, label: t[name] });
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField {...field('recipientName')} autoComplete="name" />
        <TextField {...field('phone')} description={t.phoneHint} type="tel" dir="ltr" autoComplete="tel" />
        <TextField {...field('province')} autoComplete="address-level1" />
        <TextField {...field('city')} autoComplete="address-level2" />
      </div>
      <TextField {...field('line1')} autoComplete="address-line1" />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField {...field('line2')} autoComplete="address-line2" />
        <TextField {...field('postalCode')} description={t.postalCodeHint} dir="ltr" autoComplete="postal-code" />
      </div>
    </>
  );
}
