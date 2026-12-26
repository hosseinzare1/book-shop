import type { AddressInput } from '@/lib/api/types';
import { toPersianDigits } from '@/lib/format';

/** A postal address in three lines: name, address, postal code and phone. */
export function AddressLines({ address }: { address: AddressInput }) {
  const { recipientName, province, city, line1, line2, postalCode, phone } = address;
  return (
    <>
      <bdi>{recipientName}</bdi>
      <br />
      {[province, city, line1, line2].filter(Boolean).join('، ')}
      <br />
      <bdi>{toPersianDigits(postalCode)}</bdi> · <bdi dir="ltr">{toPersianDigits(phone)}</bdi>
    </>
  );
}
