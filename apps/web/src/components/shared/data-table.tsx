'use client';

import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import type { MouseEvent, ReactNode } from 'react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Skeleton } from '@/components/ui/skeleton';
import type { Page } from '@/lib/api/types';
import { cn } from '@/lib/utils';
import { fa } from '@/messages/fa';
import { Pagination } from './pagination';
import { EmptyState, ErrorState } from './states';

export type Column<T> = {
  /** Unique name. For a sortable column it must match the API: `title` sorts by `title_asc` / `title_desc`. */
  id: string;
  header: string;
  cell: (row: T) => ReactNode;
  sortable?: boolean;
  className?: string;
};

type DataTableProps<T> = {
  columns: Column<T>[];
  /** The result of `useQuery` for one page of rows. */
  query: { data?: Page<T>; error: unknown; isPending: boolean; isFetching: boolean; refetch: () => unknown };
  getRowId: (row: T) => string;
  onPageChange: (page: number) => void;
  /** Current sort from the URL, e.g. `price_desc`. The API sorts, not the browser. */
  sort?: string;
  onSortChange?: (sort: string) => void;
  onRowClick?: (row: T) => void;
  emptyMessage?: string;
};

/** A table with loading, empty and error states, server-side sorting and pagination. */
export function DataTable<T>({
  columns,
  query,
  getRowId,
  onPageChange,
  sort,
  onSortChange,
  onRowClick,
  emptyMessage,
}: DataTableProps<T>) {
  const { data, error, isPending, isFetching, refetch } = query;

  if (isPending) return <Frame><TableSkeleton /></Frame>;
  if (error || !data) return <Frame><ErrorState error={error} onRetry={() => void refetch()} /></Frame>;

  return (
    <div className="space-y-3">
      <Frame busy={isFetching}>
        {data.items.length === 0 ? (
          <EmptyState message={emptyMessage} />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                {columns.map((column) => (
                  <TableHead
                    key={column.id}
                    className={cn('px-4 first:ps-6 last:pe-6', column.className)}
                    aria-sort={column.sortable ? ariaSort(column.id, sort) : undefined}
                  >
                    {column.sortable && onSortChange ? (
                      <SortButton column={column} sort={sort} onSortChange={onSortChange} />
                    ) : (
                      column.header
                    )}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.items.map((row) => (
                <TableRow
                  key={getRowId(row)}
                  className={cn(onRowClick && 'cursor-pointer')}
                  onClick={onRowClick && ((event) => isRowClick(event) && onRowClick(row))}
                >
                  {columns.map((column) => (
                    <TableCell key={column.id} className={cn('px-4 py-3 first:ps-6 last:pe-6', column.className)}>
                      {column.cell(row)}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Frame>
      <Pagination page={data.page} limit={data.limit} total={data.total} onPageChange={onPageChange} />
    </div>
  );
}

function Frame({ children, busy }: { children: ReactNode; busy?: boolean }) {
  return (
    <div aria-busy={busy} className={cn('bg-card overflow-hidden rounded-3xl transition-opacity', busy && 'opacity-60')}>
      {children}
    </div>
  );
}

function TableSkeleton() {
  return (
    <div role="status" className="space-y-3 p-6">
      <span className="sr-only">{fa.common.table.loading}</span>
      {Array.from({ length: 8 }, (_, index) => <Skeleton key={index} className="h-11" />)}
    </div>
  );
}

function SortButton<T>({
  column,
  sort,
  onSortChange,
}: {
  column: Column<T>;
  sort?: string;
  onSortChange: (sort: string) => void;
}) {
  const direction = ariaSort(column.id, sort);
  const Icon = direction === 'ascending' ? ArrowUp : direction === 'descending' ? ArrowDown : ArrowUpDown;
  return (
    <button
      type="button"
      aria-label={fa.common.table.sortBy(column.header)}
      className="hover:text-foreground focus-visible:ring-ring inline-flex min-h-8 items-center gap-1 rounded-sm outline-none focus-visible:ring-2"
      onClick={() => onSortChange(`${column.id}_${direction === 'ascending' ? 'desc' : 'asc'}`)}
    >
      {column.header}
      <Icon className="size-3.5" aria-hidden />
    </button>
  );
}

function ariaSort(id: string, sort?: string): 'ascending' | 'descending' | 'none' {
  if (sort === `${id}_asc`) return 'ascending';
  if (sort === `${id}_desc`) return 'descending';
  return 'none';
}

/**
 * A click on a button or link inside the row is not a row click. Neither is a click in a dialog the row
 * opened or on its backdrop: React passes those on to the row, although they are elsewhere on the page.
 */
function isRowClick({ target, currentTarget }: MouseEvent<HTMLTableRowElement>): boolean {
  return target instanceof Element && currentTarget.contains(target) && target.closest('button, a, input') === null;
}
