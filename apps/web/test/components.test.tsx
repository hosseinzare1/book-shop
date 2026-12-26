import { zodResolver } from '@hookform/resolvers/zod';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useForm } from 'react-hook-form';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { CheckboxGroupField, MoneyField, SelectField, TextareaField } from '@/components/form';
import { DataTable, type Column } from '@/components/shared/data-table';
import { StatusBadge } from '@/components/shared/status-badge';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { ApiError } from '@/lib/problem';
import { problemMessages } from '@/messages/fa/errors';

type Row = { id: string; title: string };
const columns: Column<Row>[] = [
  { id: 'title', header: 'عنوان', sortable: true, cell: (row) => row.title },
  { id: 'actions', header: 'عملیات', cell: () => <button>edit</button> },
];
const page = { items: [{ id: '1', title: 'Dune' }], page: 2, limit: 1, total: 3 };
const ok = { data: page, error: null, isPending: false, isFetching: false, refetch: vi.fn() };
const base = { columns, getRowId: (row: Row) => row.id, onPageChange: vi.fn() };

describe('DataTable', () => {
  it('sorts, pages and opens a row', async () => {
    const onSortChange = vi.fn();
    const onPageChange = vi.fn();
    const onRowClick = vi.fn();
    render(<DataTable {...base} query={ok} sort="title_asc" {...{ onSortChange, onPageChange, onRowClick }} />);

    expect(screen.getByRole('columnheader', { name: /عنوان/ })).toHaveAttribute('aria-sort', 'ascending');
    await userEvent.click(screen.getByRole('button', { name: /مرتب‌سازی/ }));
    expect(onSortChange).toHaveBeenCalledWith('title_desc');

    expect(screen.getByText('صفحهٔ ۲ از ۳ (۳ مورد)')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'بعدی' }));
    await userEvent.click(screen.getByRole('button', { name: 'قبلی' }));
    expect(onPageChange.mock.calls).toEqual([[3], [1]]);

    await userEvent.click(screen.getByRole('button', { name: 'edit' }));
    expect(onRowClick).not.toHaveBeenCalled();
    await userEvent.click(screen.getByText('Dune'));
    expect(onRowClick).toHaveBeenCalledWith(page.items[0]);
  });

  it('does not open the row for a click in or next to a dialog of that row', async () => {
    const onRowClick = vi.fn();
    const dialog = () => (
      <Dialog defaultOpen>
        <DialogContent aria-describedby={undefined}>
          <DialogTitle>stock</DialogTitle>
        </DialogContent>
      </Dialog>
    );
    render(<DataTable {...base} columns={[{ id: 'stock', header: 'stock', cell: dialog }]} query={ok} onRowClick={onRowClick} />);

    await userEvent.click(screen.getByText('stock', { selector: 'h2' }));
    await userEvent.click(document.querySelector('[data-slot="dialog-overlay"]')!);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(onRowClick).not.toHaveBeenCalled();
  });

  it('shows the loading, empty and error states', async () => {
    const { rerender } = render(<DataTable {...base} query={{ ...ok, data: undefined, isPending: true }} />);
    expect(screen.getByRole('status')).toHaveTextContent('در حال بارگذاری');

    rerender(<DataTable {...base} query={{ ...ok, data: { ...page, items: [], total: 0 } }} emptyMessage="خالی" />);
    expect(screen.getByRole('status')).toHaveTextContent('خالی');

    const refetch = vi.fn();
    const error = new ApiError('service-unavailable', 503);
    rerender(<DataTable {...base} query={{ ...ok, data: undefined, error, refetch }} />);
    expect(screen.getByRole('alert')).toHaveTextContent(problemMessages['service-unavailable']!);
    await userEvent.click(screen.getByRole('button', { name: 'تلاش دوباره' }));
    expect(refetch).toHaveBeenCalled();
  });
});

it('StatusBadge shows the Persian label', () => {
  render(<StatusBadge type="order" status="SHIPPED" />);
  expect(screen.getByText('ارسال‌شده')).toBeInTheDocument();
});

describe('form fields', () => {
  const schema = z.object({
    price: z.number({ error: 'قیمت نادرست' }).positive(),
    categories: z.array(z.string()).min(1, 'دسته لازم است'),
    language: z.string(),
    note: z.string(),
  });
  type Values = z.infer<typeof schema>;

  function TestForm({ onSubmit }: { onSubmit: (values: Values) => void }) {
    const form = useForm<Values>({
      resolver: zodResolver(schema),
      defaultValues: { price: 450_000, categories: [], language: 'en', note: '' },
    });
    return (
      <form onSubmit={form.handleSubmit((values) => onSubmit(values))}>
        <MoneyField control={form.control} name="price" label="قیمت" />
        <CheckboxGroupField control={form.control} name="categories" label="دسته" options={[{ value: 'fantasy', label: 'فانتزی' }]} />
        <SelectField control={form.control} name="language" label="زبان" options={[{ value: 'en', label: 'انگلیسی' }, { value: 'fa', label: 'فارسی' }]} />
        <TextareaField control={form.control} name="note" label="توضیح" />
        <button>send</button>
        <button type="button" onClick={() => form.reset({ price: 7, categories: [], language: 'en', note: '' })}>reset</button>
      </form>
    );
  }

  it('reads Persian digits, shows errors next to the field and submits numbers', async () => {
    const onSubmit = vi.fn();
    const user = userEvent.setup();
    render(<TestForm onSubmit={onSubmit} />);
    const price = screen.getByLabelText('قیمت');
    expect(price).toHaveValue('۴۵۰٬۰۰۰');

    await user.clear(price);
    await user.type(price, 'abc');
    await user.click(screen.getByRole('button', { name: 'send' }));
    expect(await screen.findByText('قیمت نادرست')).toBeInTheDocument();
    expect(screen.getByText('دسته لازم است')).toBeInTheDocument();
    expect(price).toHaveAttribute('aria-invalid', 'true');
    expect(price).toHaveValue('abc');

    await user.clear(price);
    await user.type(price, '۱۲۰۰۰');
    await user.tab();
    expect(price).toHaveValue('۱۲٬۰۰۰');
    await user.click(screen.getByLabelText('فانتزی'));
    await user.click(screen.getByLabelText('زبان'));
    await user.click(await screen.findByRole('option', { name: 'فارسی' }));
    await user.type(screen.getByLabelText('توضیح'), 'hi');
    await user.click(screen.getByRole('button', { name: 'send' }));
    expect(onSubmit).toHaveBeenCalledWith({ price: 12_000, categories: ['fantasy'], language: 'fa', note: 'hi' });

    await user.click(screen.getByRole('button', { name: 'reset' }));
    expect(price).toHaveValue('۷');
  });
});
