import type { ReactNode } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import type { Page } from '@/lib/api/types';
import { cn } from '@/lib/utils';
import { fa } from '@/messages/fa';
import { Pagination } from './pagination';
import { ErrorState } from './states';

type PagedListProps<T> = {
  /** Name of the list for screen readers. */
  label: string;
  /** The result of `useQuery` for one page of items. */
  query: { data?: Page<T>; error: unknown; isPending: boolean; isFetching: boolean; refetch: () => unknown };
  getId: (item: T) => string;
  renderItem: (item: T) => ReactNode;
  onPageChange: (page: number) => void;
  empty: ReactNode;
};

/** A list of cards with loading, empty and error states and pages. For rows with many columns use DataTable. */
export function PagedList<T>({ label, query, getId, renderItem, onPageChange, empty }: PagedListProps<T>) {
  const { data, error, isPending, isFetching, refetch } = query;
  if (isPending) {
    return (
      <div role="status" className="space-y-3">
        <span className="sr-only">{fa.common.table.loading}</span>
        {[1, 2, 3].map((key) => <Skeleton key={key} className="h-24 rounded-3xl" />)}
      </div>
    );
  }
  if (error || !data) {
    return (
      <div className="bg-card rounded-3xl">
        <ErrorState error={error} onRetry={() => void refetch()} />
      </div>
    );
  }
  if (data.items.length === 0) return empty;
  return (
    <div className="space-y-5">
      <ul aria-label={label} aria-busy={isFetching} className={cn('space-y-3 transition-opacity', isFetching && 'opacity-60')}>
        {data.items.map((item) => (
          <li key={getId(item)} className="bg-card relative rounded-3xl transition-shadow has-[a:hover]:shadow-lg has-[a:hover]:shadow-black/8">
            {renderItem(item)}
          </li>
        ))}
      </ul>
      {data.total > data.limit && (
        <Pagination page={data.page} limit={data.limit} total={data.total} onPageChange={onPageChange} />
      )}
    </div>
  );
}
