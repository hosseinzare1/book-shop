'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { BookCover } from '@/components/shared/book-cover';
import { DataTable, type Column } from '@/components/shared/data-table';
import { FilterSelect } from '@/components/shared/filter-select';
import { SearchInput } from '@/components/shared/search-input';
import { Badge } from '@/components/ui/badge';
import { useListParams } from '@/hooks/use-list-params';
import type { BookSort } from '@/lib/api/books';
import type { Book } from '@/lib/api/types';
import { formatMoney, formatNumber } from '@/lib/format';
import { fa } from '@/messages/fa';
import { AdjustStockButton } from './adjust-stock-dialog';
import { useBooks, useCategories } from './queries';

const t = fa.adminBooks;
const PAGE_SIZE = 20;
const sorts: BookSort[] = ['title_asc', 'title_desc', 'price_asc', 'price_desc'];

export function BooksList() {
  const router = useRouter();
  // 1. Search, filter, sort and page come from the URL.
  const { page, get, setParams } = useListParams();
  const q = get('q');
  const category = get('category');
  const sort = sorts.find((value) => value === get('sort'));

  // 2. Load the matching page of books and the category names.
  const books = useBooks({
    q: q || undefined,
    category: category || undefined,
    sort,
    page,
    limit: PAGE_SIZE,
  });
  const categories = useCategories();
  const categoryName = (slug: string) => categories.data?.find((item) => item.slug === slug)?.name ?? slug;

  // 3. Describe the columns.
  const columns: Column<Book>[] = [
    {
      id: 'cover',
      header: t.columns.cover,
      cell: (book) => <BookCover url={book.coverUrl} title={book.title} />,
    },
    {
      id: 'title',
      header: t.columns.title,
      // Long texts wrap, so the stock and its button stay on screen.
      className: 'whitespace-normal',
      sortable: true,
      cell: (book) => (
        <Link href={`/admin/books/${book.id}`} className="font-medium hover:underline">
          <bdi>{book.title}</bdi>
        </Link>
      ),
    },
    {
      id: 'authors',
      header: t.columns.authors,
      className: 'whitespace-normal',
      cell: (book) => <bdi>{book.authors.join('، ')}</bdi>,
    },
    {
      id: 'category',
      header: t.columns.category,
      className: 'whitespace-normal',
      cell: (book) => book.categories.map(categoryName).join('، ') || fa.common.noValue,
    },
    {
      id: 'price',
      header: t.columns.price,
      sortable: true,
      cell: (book) => formatMoney(book.price),
    },
    {
      id: 'stock',
      header: t.columns.stock,
      cell: (book) =>
        book.stock.available === 0 ? (
          <Badge variant="destructive">{formatNumber(0)}</Badge>
        ) : (
          formatNumber(book.stock.available)
        ),
    },
    {
      id: 'actions',
      header: fa.common.table.actions,
      cell: (book) => <AdjustStockButton book={book} />,
    },
  ];

  // 4. Show the filters and the table.
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3">
        <SearchInput value={q} onChange={(value) => setParams({ q: value })} placeholder={t.searchPlaceholder} />
        <FilterSelect
          label={t.filterCategory}
          value={category}
          onChange={(value) => setParams({ category: value })}
          options={(categories.data ?? []).map(({ slug, name }) => ({ value: slug, label: name }))}
        />
      </div>
      <DataTable
        columns={columns}
        query={books}
        getRowId={(book) => book.id}
        onPageChange={(next) => setParams({ page: next })}
        sort={sort}
        onSortChange={(next) => setParams({ sort: next })}
        onRowClick={(book) => router.push(`/admin/books/${book.id}`)}
        emptyMessage={t.empty}
      />
    </div>
  );
}
