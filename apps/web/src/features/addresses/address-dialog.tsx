'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import type { Address } from '@/lib/api/types';
import { applyFieldErrors, getErrorMessage } from '@/lib/problem';
import { fa } from '@/messages/fa';
import { AddressFields } from './address-fields';
import { addressSchema, emptyAddress, toAddressForm } from './address-schema';
import { useSaveAddress } from './queries';

const t = fa.account.addresses;

/** Adds an address, or edits `address`. Render it only while it is open, so it starts with fresh values. */
export function AddressDialog({ address, onClose }: { address?: Address; onClose: () => void }) {
  const save = useSaveAddress(address?.id);
  const form = useForm({
    resolver: zodResolver(addressSchema),
    defaultValues: address ? toAddressForm(address) : emptyAddress,
  });

  const onSubmit = form.handleSubmit(({ line2, ...values }) =>
    save.mutate(
      // null removes the second line of an address that had one.
      { ...values, line2: line2 || null },
      {
        onSuccess: () => {
          toast.success(t.saved);
          onClose();
        },
        onError: (error) => {
          if (!applyFieldErrors(error, form)) toast.error(getErrorMessage(error));
        },
      },
    ),
  );

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-dvh overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{address ? t.editTitle : t.add}</DialogTitle>
          <DialogDescription className="sr-only">{fa.shop.checkout.address}</DialogDescription>
        </DialogHeader>
        <form method="post" noValidate className="space-y-4" onSubmit={onSubmit}>
          <AddressFields control={form.control} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {fa.common.actions.cancel}
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {fa.common.actions.save}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
