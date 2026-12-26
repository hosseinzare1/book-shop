import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createBook,
  deleteBook,
  getBook,
  listBooks,
  listCategories,
  updateBook,
  type ListBooksParams,
} from '@/lib/api/books';
import type { CreateBookInput, UpdateBookInput } from '@/lib/api/types';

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
