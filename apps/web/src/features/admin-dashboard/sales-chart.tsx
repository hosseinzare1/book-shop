import type { OrderStats } from '@/lib/api/types';
import { formatDay, formatMoney, formatNumber, rialsToToman } from '@/lib/format';
import { cn } from '@/lib/utils';
import { fa } from '@/messages/fa';

const t = fa.adminDashboard;

/** 1, 2 or 5 times a power of ten: the first such step that needs at most four lines. */
export function axisStep(max: number): number {
  const power = 10 ** Math.floor(Math.log10(Math.max(max, 1)));
  return [0.2, 0.5, 1, 2, 5].map((factor) => factor * power).find((step) => max / step <= 4)!;
}

/** Sales per day as columns, in Toman. Time runs from right to left, like the text. */
export function SalesChart({ stats }: { stats: OrderStats }) {
  const { daily } = stats;
  const values = daily.map(({ sales }) => rialsToToman(sales.amountMinor));
  const max = Math.max(...values);
  const step = axisStep(max);
  const lines = Math.max(1, Math.ceil(max / step));
  const top = lines * step;
  const best = daily[values.indexOf(max)]!;
  // With many days only some names fit below the columns.
  const labelEvery = Math.ceil(daily.length / 5);
  const days = formatNumber(stats.days);

  return (
    <div className="space-y-4">
      <div
        role="img"
        aria-label={max === 0 ? t.noSales : t.chartSummary(days, formatMoney(stats.sales), `${formatDay(best.date)}، ${formatMoney(best.sales)}`)}
        className="relative flex h-64 gap-3 pt-8 text-xs"
      >
        <div className="text-muted-foreground relative mb-7 w-16 shrink-0">
          {max > 0 && Array.from({ length: lines + 1 }, (_, index) => (
            <span key={index} className="absolute end-0 translate-y-1/2 whitespace-nowrap" style={{ bottom: `${(index / lines) * 100}%` }}>
              {formatNumber(index * step)}
            </span>
          ))}
        </div>
        <div className="relative min-w-0 flex-1">
          <div className="absolute inset-x-0 top-0 bottom-7">
            {Array.from({ length: lines + 1 }, (_, index) => (
              <span
                key={index}
                className={cn('absolute inset-x-0 h-px', index === 0 ? 'bg-input' : 'bg-border')}
                style={{ bottom: `${(index / lines) * 100}%` }}
              />
            ))}
          </div>
          <ol className="relative flex h-full">
            {daily.map(({ date, sales, orderCount }, index) => (
              // The whole column reacts to the mouse, also above a low bar.
              <li key={date} className="group relative flex min-w-0 flex-1 flex-col">
                <span className="group-hover:bg-primary/5 flex flex-1 items-end justify-center rounded-t-lg px-px">
                  <span
                    className="bg-primary w-full max-w-7 rounded-t-[4px]"
                    style={{ height: `${(values[index]! / top) * 100}%`, minHeight: values[index]! > 0 ? 3 : 0 }}
                  />
                </span>
                <span className="text-muted-foreground flex h-7 items-end justify-center whitespace-nowrap">
                  {index % labelEvery === 0 && formatDay(date)}
                </span>
                <span
                  className={cn(
                    'bg-foreground text-background pointer-events-none absolute -top-8 z-10 hidden rounded-lg px-3 py-1.5 whitespace-nowrap shadow-lg group-hover:block',
                    index < daily.length / 2 ? 'start-0' : 'end-0',
                  )}
                >
                  {formatDay(date)}: <b>{formatMoney(sales)}</b> · {t.orderCount(formatNumber(orderCount))}
                </span>
              </li>
            ))}
          </ol>
          {max === 0 && (
            <p className="text-muted-foreground absolute inset-0 flex items-center justify-center text-sm">{t.noSales}</p>
          )}
        </div>
      </div>

      <details className="text-sm">
        <summary className="text-primary w-fit cursor-pointer font-semibold">{t.showTable}</summary>
        <table className="mt-3 w-full max-w-lg">
          <thead className="text-muted-foreground text-xs">
            <tr>
              {[t.day, t.sales, t.orders].map((title) => <th key={title} className="py-1.5 text-start font-medium">{title}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y tabular-nums">
            {[...daily].reverse().map(({ date, sales, orderCount }) => (
              <tr key={date}>
                <td className="py-1.5">{formatDay(date)}</td>
                <td>{formatMoney(sales)}</td>
                <td>{formatNumber(orderCount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
