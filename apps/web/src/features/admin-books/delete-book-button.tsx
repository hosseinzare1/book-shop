'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { Button } from '@/components/ui/button';
import type { Book } from '@/lib/api/types';
import { getErrorMessage } from '@/lib/problem';
import { fa } from '@/messages/fa';
import { useDeleteBook } from './queries';

const t = fa.adminBooks;

export function DeleteBookButton({ book }: { book: Book }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const deleteBook = useDeleteBook();

  function confirm() {
    deleteBook.mutate(book.id, {
      onSuccess: () => {
        toast.success(t.deleted);
        router.push('/admin/books');
      },
      onError: (error) => toast.error(getErrorMessage(error)),
      onSettled: () => setOpen(false),
    });
  }

  return (
    <>
      <Button variant="destructive" onClick={() => setOpen(true)}>
        {t.delete}
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={t.confirmDelete.title}
        description={
          <>
            <p>
              <bdi className="text-foreground font-medium">{book.title}</bdi>
            </p>
            <p>{t.confirmDelete.description}</p>
          </>
        }
        confirmLabel={t.delete}
        destructive
        isPending={deleteBook.isPending}
        onConfirm={confirm}
      />
    </>
  );
}
