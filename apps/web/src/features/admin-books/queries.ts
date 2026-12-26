import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  adjustBookStock,
  createBook,
  deleteBook,
  getBook,
  listBooks,
  listCategories,
  updateBook,
  type ListBooksParams,
} from '@/lib/api/books';
import type { Book, CreateBookInput, Page, StockAdjustmentInput, UpdateBookInput } from '@/lib/api/types';

/** Every query of this section starts with this key, so one call can refresh them all. */
export const booksKey = ['admin-books'];

export function useBooks(params: ListBooksParams) {
  return useQuery({
    queryKey: [...booksKey, params],
    queryFn: () => listBooks(params),
    // Keep the old rows on screen while the next page loads.
    placeholderData: keepPreviousData,
  });
}

export function useCategories() {
  return useQuery({
    queryKey: [...booksKey, 'categories'],
    queryFn: listCategories,
    staleTime: 5 * 60_000,
  });
}

export function useBook(bookId: string) {
  return useQuery({
    queryKey: [...booksKey, bookId],
    queryFn: () => getBook(bookId),
  });
}

export function useCreateBook() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateBookInput) => createBook(input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: booksKey }),
  });
}

export function useUpdateBook(bookId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateBookInput) => updateBook(bookId, input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: booksKey }),
  });
}

export function useAdjustBookStock() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ bookId, input }: { bookId: string; input: StockAdjustmentInput }) => adjustBookStock(bookId, input),
    onSuccess: (updated) => {
      // Search pages can stay cached for a few seconds after a stock change, so write the
      // PATCH result into the list instead of refetching a stale page.
      queryClient.setQueryData([...booksKey, updated.id], updated);
      queryClient.setQueriesData({ queryKey: booksKey }, (current) => {
        if (!current || typeof current !== 'object' || !('items' in current)) return current;
        const page = current as Page<Book>;
        return { ...page, items: page.items.map((book) => (book.id === updated.id ? updated : book)) };
      });
    },
  });
}

export function useDeleteBook() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (bookId: string) => deleteBook(bookId),
    onSuccess: (_void, bookId) => {
      // Drop the detail query first: refetching it would 404 and flash an error before the list opens.
      queryClient.removeQueries({ queryKey: [...booksKey, bookId] });
      return queryClient.invalidateQueries({ queryKey: booksKey });
    },
  });
}
