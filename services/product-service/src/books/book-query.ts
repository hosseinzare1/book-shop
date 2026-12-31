import type { SortOrder } from 'mongoose';
import type { BookSort, ListBooksQuery } from './dto/book.dto';

export interface BuiltQuery {
  filter: Record<string, unknown>;
  sort: Record<string, SortOrder | { $meta: 'textScore' }>;
  /** Only with `q`: adds the text score so results can be sorted by relevance. */
  projection?: Record<string, { $meta: 'textScore' }>;
}

/**
 * GET /books query -> MongoDB filter + sort. Pure, so it is unit-tested without a database.
 * Every sort ends with `_id` so pages are stable when the main key has ties.
 */
export function buildBookQuery(q: Pick<ListBooksQuery, 'q' | 'category' | 'author' | 'minPrice' | 'maxPrice' | 'inStock' | 'sort'>): BuiltQuery {
  const filter: Record<string, unknown> = { deletedAt: null };
  if (q.q) filter.$text = { $search: q.q };
  if (q.category) filter.categories = q.category;
  if (q.author) filter.authors = q.author;
  if (q.minPrice !== undefined || q.maxPrice !== undefined) {
    filter['price.amountMinor'] = {
      ...(q.minPrice !== undefined ? { $gte: q.minPrice } : {}),
      ...(q.maxPrice !== undefined ? { $lte: q.maxPrice } : {}),
    };
  }
  if (q.inStock) filter['stock.available'] = { $gt: 0 };

  const sort = effectiveSort(q.sort, Boolean(q.q));
  const built: BuiltQuery = { filter, sort: SORT_SPECS[sort] };
  if (q.q) built.projection = { score: { $meta: 'textScore' } };
  return built;
}

/** `relevance` only means something with a search text; otherwise the default is `newest`. */
export function effectiveSort(sort: BookSort | undefined, hasText: boolean): BookSort {
  if (!sort) return hasText ? 'relevance' : 'newest';
  if (sort === 'relevance' && !hasText) return 'newest';
  return sort;
}

const SORT_SPECS: Record<BookSort, BuiltQuery['sort']> = {
  relevance: { score: { $meta: 'textScore' }, _id: 1 },
  newest: { createdAt: -1, _id: -1 },
  title_asc: { title: 1, _id: 1 },
  title_desc: { title: -1, _id: -1 },
  price_asc: { 'price.amountMinor': 1, _id: 1 },
  price_desc: { 'price.amountMinor': -1, _id: -1 },
  bestselling: { soldCount: -1, _id: -1 },
  stock_asc: { 'stock.available': 1, _id: 1 },
};

/** "The Lord of the Rings!" -> "the-lord-of-the-rings". Accents are dropped; empty -> "book". */
export function slugify(title: string): string {
  const slug = title
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/g, '');
  return slug || 'book';
}
