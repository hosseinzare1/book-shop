import { productApi, unwrap } from './client';
import type { Book, Category, CreateBookInput, Page, StockAdjustmentInput, UpdateBookInput } from './types';

export type BookSort = 'relevance' | 'newest' | 'title_asc' | 'title_desc' | 'price_asc' | 'price_desc' | 'bestselling' | 'stock_asc';
export type ListBooksParams = { q?: string; category?: string; author?: string; minPrice?: number; maxPrice?: number; inStock?: boolean; sort?: BookSort; page?: number; limit?: number };

/** GET /books */
export function listBooks(params: ListBooksParams): Promise<Page<Book>> {
  return unwrap(productApi.GET('/books', { params: { query: params } }));
}

/** GET /categories */
export async function listCategories(): Promise<Category[]> {
  return (await unwrap(productApi.GET('/categories'))).items;
}

/** GET /books/:bookId */
export function getBook(bookId: string): Promise<Book> {
  return unwrap(productApi.GET('/books/{bookId}', { params: { path: { bookId } } }));
}

/** POST /books */
export function createBook(input: CreateBookInput): Promise<Book> {
  // The generated type requires `language` and `initialStock`, but the API has defaults (en, 0).
  return unwrap(productApi.POST('/books', { body: { language: 'en', initialStock: 0, ...input } }));
}

/** PATCH /books/:bookId. Send only the changed fields. */
export function updateBook(bookId: string, input: UpdateBookInput): Promise<Book> {
  return unwrap(productApi.PATCH('/books/{bookId}', { params: { path: { bookId } }, body: input }));
}

/** DELETE /books/:bookId (soft delete) */
export async function deleteBook(bookId: string): Promise<void> {
  await unwrap(productApi.DELETE('/books/{bookId}', { params: { path: { bookId } } }));
}

/** PATCH /books/:bookId/stock */
export function adjustBookStock(bookId: string, input: StockAdjustmentInput): Promise<Book> {
  return unwrap(productApi.PATCH('/books/{bookId}/stock', { params: { path: { bookId } }, body: input }));
}
