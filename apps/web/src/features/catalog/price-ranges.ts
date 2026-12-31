import { formatNumber } from '@/lib/format';
import { fa } from '@/messages/fa';

/** The price filter: the value in the URL and its limits in Toman. Each holds a good part of the catalog. */
export const priceRanges: Record<string, { min?: number; max?: number }> = {
  '0-300': { max: 300_000 },
  '300-600': { min: 300_000, max: 600_000 },
  '600-900': { min: 600_000, max: 900_000 },
  '900': { min: 900_000 },
};

export function priceLabel(key: string): string {
  const t = fa.shop.catalog;
  const { min, max } = priceRanges[key]!;
  if (min === undefined) return t.priceUpTo(formatNumber(max!));
  return max === undefined ? t.priceFrom(formatNumber(min)) : t.priceBetween(formatNumber(min), formatNumber(max));
}

/** Prices in the API are whole rials: Toman × 10. */
export function priceParams(key: string): { minPrice?: number; maxPrice?: number } {
  const { min, max } = priceRanges[key] ?? {};
  return { minPrice: min && min * 10, maxPrice: max && max * 10 };
}
