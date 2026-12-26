'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { Button } from '@/components/ui/button';
import type { Order } from '@/lib/api/types';
import { getErrorMessage } from '@/lib/problem';
import { fa } from '@/messages/fa';
import { useCancelOrder, useUpdateOrderStatus } from './queries';

const t = fa.adminOrders;

type Action = 'ship' | 'deliver' | 'cancel';

function actionsFor(status: Order['status']): Action[] {
  if (status === 'CONFIRMED') return ['ship', 'cancel'];
  if (status === 'SHIPPED') return ['deliver'];
  if (status === 'PAYMENT_FAILED') return ['cancel'];
  return [];
}

const labels: Record<Action, string> = {
  ship: t.markShipped,
  deliver: t.markDelivered,
  cancel: t.cancel,
};

export function OrderActions({ order }: { order: Order }) {
  const [open, setOpen] = useState(false);
  // Chosen when the dialog opens, so a refresh cannot swap the action under the admin.
  const [action, setAction] = useState<Action>('ship');
  const updateStatus = useUpdateOrderStatus(order.id);
  const cancelOrder = useCancelOrder(order.id);
  const pending = updateStatus.isPending || cancelOrder.isPending;
  const available = actionsFor(order.status);

  function openDialog(next: Action) {
    setAction(next);
    setOpen(true);
  }

  function confirm() {
    const onError = (error: unknown) => toast.error(getErrorMessage(error));
    const onSettled = () => setOpen(false);
    if (action === 'cancel') {
      cancelOrder.mutate(undefined, {
        onSuccess: () => toast.success(t.cancelled),
        onError,
        onSettled,
      });
      return;
    }
    updateStatus.mutate(action === 'ship' ? 'SHIPPED' : 'DELIVERED', {
      onSuccess: () => toast.success(t.updated),
      onError,
      onSettled,
    });
  }

  if (available.length === 0) return null;

  return (
    <div className="flex flex-wrap gap-2">
      {available.map((item) => (
        <Button
          key={item}
          variant={item === 'cancel' ? 'destructive' : 'default'}
          onClick={() => openDialog(item)}
        >
          {labels[item]}
        </Button>
      ))}
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={action === 'ship' ? t.confirm.shipTitle : action === 'deliver' ? t.confirm.deliverTitle : t.confirm.cancelTitle}
        description={
          action === 'ship' ? t.confirm.shipDescription : action === 'deliver' ? t.confirm.deliverDescription : t.confirm.cancelDescription
        }
        confirmLabel={labels[action]}
        destructive={action === 'cancel'}
        isPending={pending}
        onConfirm={confirm}
      />
    </div>
  );
}
