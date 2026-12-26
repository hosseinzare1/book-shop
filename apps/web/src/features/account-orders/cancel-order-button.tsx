'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { Button } from '@/components/ui/button';
import type { Order } from '@/lib/api/types';
import { getErrorMessage } from '@/lib/problem';
import { fa } from '@/messages/fa';
import { useCancelMyOrder } from './queries';

const t = fa.account.order;

export function CancelOrderButton({ order, disabled }: { order: Order; disabled: boolean }) {
  const [open, setOpen] = useState(false);
  const cancelOrder = useCancelMyOrder(order.id);
  const paid = order.status === 'CONFIRMED';

  if (!paid && order.status !== 'PAYMENT_FAILED') return null;

  function confirm() {
    // Not `mutate`: its callbacks are dropped when this button disappears after the cancellation.
    cancelOrder.mutateAsync().then(
      () => toast.success(t.cancelled),
      (error: unknown) => {
        toast.error(getErrorMessage(error));
        setOpen(false);
      },
    );
  }

  return (
    <>
      <Button variant="destructive" disabled={disabled} onClick={() => setOpen(true)}>
        {t.cancel}
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={t.confirmCancel.title}
        description={paid ? t.confirmCancel.paid : t.confirmCancel.unpaid}
        confirmLabel={t.confirmCancel.confirm}
        destructive
        isPending={cancelOrder.isPending}
        onConfirm={confirm}
      />
    </>
  );
}
