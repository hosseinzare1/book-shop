'use client';

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { Address } from '@/lib/api/types';
import { fa } from '@/messages/fa';
import { useMyAddresses } from './queries';

const t = fa.account.addresses;

/** Fills the address of the checkout from the profile. Shows nothing when there is no saved address. */
export function SavedAddressSelect({ onSelect }: { onSelect: (address: Address) => void }) {
  const { data: addresses = [] } = useMyAddresses();
  if (addresses.length === 0) return null;
  return (
    <Select onValueChange={(id) => onSelect(addresses.find((address) => address.id === id)!)}>
      <SelectTrigger aria-label={t.choose} className="w-full">
        <SelectValue placeholder={t.choose} />
      </SelectTrigger>
      <SelectContent position="popper">
        {addresses.map(({ id, recipientName, city, line1 }) => (
          <SelectItem key={id} value={id}>
            {[recipientName, city, line1].join('، ')}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
