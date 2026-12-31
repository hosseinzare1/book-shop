import { keepPreviousData, queryOptions, useQuery } from '@tanstack/react-query';
import { getBook, listBooks, listCategories, type ListBooksParams } from '@/lib/api/books';

export function useBooks(params: ListBooksParams, { enabled = true } = {}) {
  return useQuery({
    queryKey: ['books', params],
    queryFn: () => listBooks(params),
    placeholderData: keepPreviousData,
    enabled,
  });
}

/** Also used by the cart, so both share one copy of the book. */
export const bookQuery = (bookId: string) =>
  queryOptions({ queryKey: ['book', bookId], queryFn: () => getBook(bookId) });

export function useCategories() {
  return useQuery({ queryKey: ['categories'], queryFn: listCategories, staleTime: 5 * 60_000 });
}
