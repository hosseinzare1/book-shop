'use client';

import { SlidersHorizontal, X } from 'lucide-react';
import { useState } from 'react';
import { FilterSelect } from '@/components/shared/filter-select';
import { Pagination } from '@/components/shared/pagination';
import { EmptyState, ErrorState } from '@/components/shared/states';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { useListParams } from '@/hooks/use-list-params';
import type { BookSort } from '@/lib/api/books';
import { formatNumber } from '@/lib/format';
import { cn } from '@/lib/utils';
import { fa } from '@/messages/fa';
import { BookGrid, BookGridSkeleton } from './book-grid';
import { categoryStyle } from './category-style';
import { FilterPanel } from './filter-panel';
import { priceLabel, priceParams, priceRanges } from './price-ranges';
import { useBooks, useCategories } from './queries';

const PAGE_SIZE = 20;
const grid = 'grid grid-cols-2 gap-3 sm:grid-cols-3 md:gap-4 xl:grid-cols-4';
const t = fa.shop.catalog;
const noFilters = { q: '', category: '', price: '', inStock: '' };

/** Search, filters, sort and page live in the URL. The search box is in the page header. */
export function Catalog() {
  const { page, get, setParams } = useListParams();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const q = get('q').trim();
  const category = get('category');
  const price = get('price') in priceRanges ? get('price') : '';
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
    ...priceParams(price),
    inStock: inStock || undefined,
    sort,
    page,
    limit: PAGE_SIZE,
  });
  const categories = useCategories().data ?? [];
  const categoryName = categories.find(({ slug }) => slug === category)?.name;
  const { Icon, color } = categoryStyle(category);

  const active = [
    { name: 'q', label: q },
    { name: 'category', label: category && (categoryName ?? category) },
    { name: 'price', label: price && priceLabel(price) },
    { name: 'inStock', label: inStock ? t.inStock : '' },
  ].filter(({ label }) => label);
  const total = books.data && formatNumber(books.data.total);
  const panel = <FilterPanel {...{ categories, category, price, inStock }} onChange={setParams} />;

  return (
    <>
      <header className={cn('relative isolate overflow-hidden rounded-[2rem] p-6 md:p-10', color)}>
        <Icon className="absolute -end-6 -bottom-10 -z-10 size-52 opacity-15 md:size-64" strokeWidth={1.25} aria-hidden />
        <h1 className="font-display text-3xl font-black md:text-5xl">
          {q ? <>{t.resultsFor} «<bdi>{q}</bdi>»</> : (categoryName ?? t.title)}
        </h1>
        <p className="mt-2 min-h-7 font-semibold">{total && fa.shop.home.bookCount(total)}</p>
      </header>

      <div className="grid items-start gap-6 lg:grid-cols-[16rem_minmax(0,1fr)]">
        <aside aria-label={t.filters} className="bg-card sticky top-24 hidden max-h-[calc(100dvh-7rem)] overflow-y-auto rounded-3xl p-4 lg:block">
          {panel}
        </aside>

        <div className="min-w-0 space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            <Sheet open={filtersOpen} onOpenChange={setFiltersOpen}>
              <SheetTrigger asChild>
                <Button variant="outline" className="lg:hidden">
                  <SlidersHorizontal aria-hidden />
                  {t.filters}
                </Button>
              </SheetTrigger>
              <SheetContent side="left" className="w-80 gap-0 overflow-y-auto">
                <SheetHeader>
                  <SheetTitle className="font-display text-xl font-bold">{t.filters}</SheetTitle>
                  <SheetDescription className="sr-only">{t.filters}</SheetDescription>
                </SheetHeader>
                <div className="px-4 pb-4">{panel}</div>
                <div className="bg-background sticky bottom-0 mt-auto border-t p-4">
                  <Button className="w-full" onClick={() => setFiltersOpen(false)}>{t.showResults(total ?? '')}</Button>
                </div>
              </SheetContent>
            </Sheet>
            {active.map(({ name, label }) => (
              <Button
                key={name}
                variant="secondary"
                size="sm"
                className="max-w-full rounded-full"
                aria-label={t.removeFilter(label)}
                onClick={() => setParams({ [name]: '' })}
              >
                <bdi className="truncate">{label}</bdi>
                <X aria-hidden />
              </Button>
            ))}
            {active.length > 1 && (
              <Button variant="link" size="sm" onClick={() => setParams(noFilters)}>{t.clearAll}</Button>
            )}
            <div className="ms-auto">
              <FilterSelect
                label={t.sort}
                value={sort ?? ''}
                onChange={(value) => setParams({ sort: value })}
                options={sorts.map((value) => ({ value, label: t.sorts[value] }))}
                allLabel={t.sorts[defaultSort]}
              />
            </div>
          </div>

          {books.isPending && <BookGridSkeleton count={PAGE_SIZE} className={grid} />}
          {books.error && <ErrorState error={books.error} onRetry={() => void books.refetch()} />}
          {books.data && !books.error && (
            <div aria-busy={books.isFetching} className={cn('space-y-6 transition-opacity', books.isPlaceholderData && 'opacity-60')}>
              {books.data.items.length === 0 ? (
                <div className="bg-card rounded-3xl pb-10 text-center">
                  <EmptyState message={t.empty} />
                  <Button onClick={() => setParams(noFilters)}>{t.clearAll}</Button>
                </div>
              ) : (
                <BookGrid books={books.data.items} className={grid} />
              )}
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
        </div>
      </div>
    </>
  );
}
