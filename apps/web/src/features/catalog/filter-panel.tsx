'use client';

import { useState } from 'react';
import type { Category } from '@/lib/api/types';
import { formatNumber } from '@/lib/format';
import { cn } from '@/lib/utils';
import { fa } from '@/messages/fa';
import { categoryStyle } from './category-style';
import { priceLabel, priceRanges } from './price-ranges';

const t = fa.shop.catalog;

type FilterPanelProps = {
  categories: Category[];
  category: string;
  price: string;
  inStock: boolean;
  onChange: (changes: Record<string, string>) => void;
};

/** The filters of the catalog: a column on large screens, a drawer on phones. */
export function FilterPanel({ categories, category, price, inStock, onChange }: FilterPanelProps) {
  return (
    <div className="space-y-6">
      <InStockFilter value={inStock} onChange={(value) => onChange({ inStock: value ? 'true' : '' })} />
      <Group title={t.category}>
        <Option active={!category} onClick={() => onChange({ category: '' })}>{t.allCategories}</Option>
        {categories.map(({ slug, name, bookCount }) => {
          const { Icon } = categoryStyle(slug);
          return (
            <Option key={slug} active={slug === category} onClick={() => onChange({ category: slug })}>
              <Icon className="size-4" aria-hidden />
              {name}
              <span className="ms-auto text-xs opacity-75">{formatNumber(bookCount)}</span>
            </Option>
          );
        })}
      </Group>
      <Group title={t.price}>
        <Option active={!price} onClick={() => onChange({ price: '' })}>{t.anyPrice}</Option>
        {Object.keys(priceRanges).map((key) => (
          <Option key={key} active={key === price} onClick={() => onChange({ price: key })}>{priceLabel(key)}</Option>
        ))}
      </Group>
    </div>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div role="group" aria-label={title}>
      <p className="mb-2 px-3 font-bold">{title}</p>
      {children}
    </div>
  );
}

function Option({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'focus-visible:ring-ring flex min-h-10 w-full items-center gap-2.5 rounded-xl px-3 text-start text-sm outline-none focus-visible:ring-2',
        active ? 'bg-primary text-primary-foreground font-bold' : 'hover:bg-accent',
      )}
    >
      {children}
    </button>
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
    <label className="bg-secondary flex min-h-12 cursor-pointer items-center gap-3 rounded-xl px-3 text-sm font-semibold">
      <input
        type="checkbox"
        className="accent-primary size-5"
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
