import { Button } from '@/components/ui/button';
import { formatNumber } from '@/lib/format';
import { fa } from '@/messages/fa';

type PaginationProps = { page: number; limit: number; total: number; onPageChange: (page: number) => void };

export function Pagination({ page, limit, total, onPageChange }: PaginationProps) {
  const pages = Math.max(1, Math.ceil(total / limit));
  const t = fa.common.table;
  return (
    <div className="text-muted-foreground flex flex-wrap items-center justify-between gap-3 text-sm">
      <p>{t.pageOf(formatNumber(page), formatNumber(pages), formatNumber(total))}</p>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onPageChange(Math.min(page - 1, pages))}>
          {t.previous}
        </Button>
        <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => onPageChange(page + 1)}>
          {t.next}
        </Button>
      </div>
    </div>
  );
}
