import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { listBooks, listCategories, type ListBooksParams } from '@/lib/api/books';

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
