'use client';

import { useState } from 'react';
import { FilterSelect } from '@/components/shared/filter-select';
import { Pagination } from '@/components/shared/pagination';
import { EmptyState, ErrorState, LoadingState } from '@/components/shared/states';
import { Button } from '@/components/ui/button';
import { useListParams } from '@/hooks/use-list-params';
import type { BookSort } from '@/lib/api/books';
import { cn } from '@/lib/utils';
import { fa } from '@/messages/fa';
import { BookGrid } from './book-grid';
import { useBooks, useCategories } from './queries';

const PAGE_SIZE = 12;
const t = fa.shop.catalog;

/** Search, filters, sort and page live in the URL. The search box is in the page header. */
export function Catalog() {
  const { page, get, setParams } = useListParams();
  const q = get('q').trim();
  const category = get('category');
  const inStock = get('inStock') === 'true';

  // The API sorts by relevance with a search text and by newest without one.
  const defaultSort = q ? 'relevance' : 'newest';
  const sorts = (Object.keys(t.sorts) as (keyof typeof t.sorts)[]).filter(
    (sort) => sort !== 'relevance' && sort !== defaultSort,
  );
  const sort = sorts.find((value) => value === get('sort')) satisfies BookSort | undefined;

  const books = useBooks({
    q: q || undefined,
    category: category || undefined,
    inStock: inStock || undefined,
    sort,
    page,
    limit: PAGE_SIZE,
  });
  const categories = useCategories();

  return (
    <>
      <h1 className="text-xl font-bold">{t.title}</h1>
      {q && (
        <p className="flex flex-wrap items-center gap-2 text-sm">
          {t.resultsFor} <bdi className="font-semibold">{q}</bdi>
          <Button variant="link" size="sm" onClick={() => setParams({ q: '' })}>
            {t.clearSearch}
          </Button>
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <FilterSelect
          label={t.category}
          value={category}
          onChange={(value) => setParams({ category: value })}
          options={(categories.data ?? []).map(({ slug, name }) => ({ value: slug, label: name }))}
        />
        <FilterSelect
          label={t.sort}
          value={sort ?? ''}
          onChange={(value) => setParams({ sort: value })}
          options={sorts.map((value) => ({ value, label: t.sorts[value] }))}
          allLabel={t.sorts[defaultSort]}
        />
        <InStockFilter value={inStock} onChange={(value) => setParams({ inStock: value ? 'true' : '' })} />
      </div>

      {books.isPending && <LoadingState />}
      {books.error && <ErrorState error={books.error} onRetry={() => void books.refetch()} />}
      {books.data && !books.error && (
        <div aria-busy={books.isFetching} className={cn('space-y-5 transition-opacity', books.isPlaceholderData && 'opacity-60')}>
          {books.data.items.length === 0 ? <EmptyState message={t.empty} /> : <BookGrid books={books.data.items} />}
          <Pagination
            page={books.data.page}
            limit={books.data.limit}
            total={books.data.total}
            onPageChange={(next) => {
              setParams({ page: next });
              window.scrollTo({ top: 0 });
            }}
          />
        </div>
      )}
    </>
  );
}

/** Next.js updates the URL value a moment after a click. The box must not wait for it, or it flips back first. */
function InStockFilter({ value, onChange }: { value: boolean; onChange: (value: boolean) => void }) {
  const [checked, setChecked] = useState(value);
  const [lastValue, setLastValue] = useState(value);
  // The URL changed, e.g. with the back button.
  if (value !== lastValue) {
    setLastValue(value);
    setChecked(value);
  }
  return (
    <label className="flex items-center gap-2 text-sm">
      <input
        type="checkbox"
        className="accent-primary size-4"
        checked={checked}
        onChange={(event) => {
          setChecked(event.target.checked);
          onChange(event.target.checked);
        }}
      />
      {t.inStock}
    </label>
  );
}
