'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { NumberField, TextField } from '@/components/form';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import type { Book } from '@/lib/api/types';
import { formatNumber } from '@/lib/format';
import { applyFieldErrors, getErrorMessage, getFieldErrorMessage } from '@/lib/problem';
import { fa } from '@/messages/fa';
import { useAdjustBookStock } from './queries';

const t = fa.adminBooks;
const required = getFieldErrorMessage('required');

const schema = z.object({
  delta: z
    .number()
    .nullable()
    .refine((value) => value !== null, required)
    .refine((value) => value === null || Number.isInteger(value), getFieldErrorMessage('invalid_type'))
    .refine((value) => value === null || value !== 0, getFieldErrorMessage('invalid_value'))
    .refine((value) => value === null || value >= -100000, getFieldErrorMessage('too_small'))
    .refine((value) => value === null || value <= 100000, getFieldErrorMessage('too_large')),
  reason: z.string().trim().max(200, getFieldErrorMessage('too_long')),
});

type StockFormValues = z.input<typeof schema>;

/** `size`: small in a table row, default next to other buttons of a page header. */
export function AdjustStockButton({ book, size = 'sm' }: { book: Book; size?: 'sm' | 'default' }) {
  const [open, setOpen] = useState(false);
  // Snapshot the row when the dialog opens, so a refresh cannot change the numbers mid-edit.
  const [current, setCurrent] = useState(book);
  const adjustStock = useAdjustBookStock();
  const form = useForm<StockFormValues>({
    resolver: zodResolver(schema),
    defaultValues: { delta: null, reason: '' },
  });

  function openDialog() {
    setCurrent(book);
    form.reset({ delta: null, reason: '' });
    setOpen(true);
  }

  function onSubmit(values: StockFormValues) {
    adjustStock.mutate(
      {
        bookId: current.id,
        input: { delta: values.delta ?? 0, ...(values.reason.trim() && { reason: values.reason.trim() }) },
      },
      {
        onSuccess: () => {
          toast.success(t.stock.updated);
          setOpen(false);
        },
        onError: (error) => {
          if (!applyFieldErrors(error, form)) toast.error(getErrorMessage(error));
        },
      },
    );
  }

  return (
    <>
      <Button variant="outline" size={size} onClick={openDialog}>
        {t.adjustStock}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t.adjustStock}</DialogTitle>
            <DialogDescription>
              <bdi>{current.title}</bdi>
            </DialogDescription>
          </DialogHeader>
          <p className="text-sm">
            {t.stock.available}: {formatNumber(current.stock.available)}
          </p>
          <p className="text-sm">
            {t.stock.reserved}: {formatNumber(current.stock.reserved)}
          </p>
          <form method="post" noValidate className="space-y-4" onSubmit={form.handleSubmit(onSubmit)}>
            <NumberField control={form.control} name="delta" label={t.stock.delta} description={t.stock.deltaHint} />
            <TextField control={form.control} name="reason" label={t.stock.reason} />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                {fa.common.actions.cancel}
              </Button>
              <Button type="submit" disabled={adjustStock.isPending}>
                {t.stock.submit}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
