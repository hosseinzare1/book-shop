'use client';

import { MapPin } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { AddressLines } from '@/components/shared/address-lines';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { EmptyState, ErrorState, LoadingState } from '@/components/shared/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { Address } from '@/lib/api/types';
import { getErrorMessage } from '@/lib/problem';
import { fa } from '@/messages/fa';
import { AddressDialog } from './address-dialog';
import { useDeleteAddress, useMyAddresses, useUpdateAddress } from './queries';

const t = fa.account.addresses;
/** The limit of the API. */
const MAX_ADDRESSES = 10;

export function AddressList() {
  const { data: addresses, error, refetch } = useMyAddresses();
  const [editing, setEditing] = useState<Address | 'new' | null>(null);
  const full = (addresses?.length ?? 0) >= MAX_ADDRESSES;

  return (
    <section className="bg-card space-y-5 rounded-3xl p-5 md:p-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-xl font-extrabold">{t.title}</h2>
        <Button variant="outline" size="sm" disabled={!addresses || full} onClick={() => setEditing('new')}>
          {t.add}
        </Button>
      </div>
      {full && <p className="text-muted-foreground text-sm">{t.full}</p>}
      {error ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : !addresses ? (
        <LoadingState />
      ) : addresses.length === 0 ? (
        <EmptyState message={t.empty} icon={MapPin} />
      ) : (
        <ul className="space-y-3">
          {addresses.map((address) => (
            <AddressItem key={address.id} address={address} onEdit={() => setEditing(address)} />
          ))}
        </ul>
      )}
      {editing && (
        <AddressDialog address={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />
      )}
    </section>
  );
}

function AddressItem({ address, onEdit }: { address: Address; onEdit: () => void }) {
  const [confirming, setConfirming] = useState(false);
  const update = useUpdateAddress(address.id);
  const remove = useDeleteAddress();
  const onError = (error: unknown) => toast.error(getErrorMessage(error));

  function confirmDelete() {
    remove.mutateAsync(address.id).then(
      () => toast.success(t.deleted),
      (error: unknown) => {
        onError(error);
        setConfirming(false);
      },
    );
  }

  return (
    <li className="bg-background space-y-3 rounded-2xl p-4">
      <div className="flex items-start justify-between gap-3">
        <p className="min-w-0 text-sm leading-7 break-words">
          <AddressLines address={address} />
        </p>
        {address.isDefault && <Badge variant="secondary">{t.isDefault}</Badge>}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={onEdit}>
          {t.edit}
        </Button>
        {!address.isDefault && (
          <Button
            variant="outline"
            size="sm"
            disabled={update.isPending}
            onClick={() => update.mutate({ isDefault: true }, { onSuccess: () => toast.success(t.saved), onError })}
          >
            {t.makeDefault}
          </Button>
        )}
        <Button variant="ghost" size="sm" onClick={() => setConfirming(true)}>
          {t.delete}
        </Button>
      </div>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={t.confirmDelete}
        description={<AddressLines address={address} />}
        confirmLabel={t.delete}
        destructive
        isPending={remove.isPending}
        onConfirm={confirmDelete}
      />
    </li>
  );
}
