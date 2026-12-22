'use client';

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { fa } from '@/messages/fa';

const ALL = 'all';

type FilterSelectProps = {
  label: string;
  /** Empty string = no filter. */
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
};

/** A drop-down filter for a list, with an "all" option. */
export function FilterSelect({ label, value, onChange, options }: FilterSelectProps) {
  return (
    <Select value={value || ALL} onValueChange={(next) => onChange(next === ALL ? '' : next)}>
      <SelectTrigger aria-label={label} className="bg-card min-w-36">
        <span className="text-muted-foreground">{label}:</span>
        <SelectValue />
      </SelectTrigger>
      <SelectContent position="popper">
        <SelectItem value={ALL}>{fa.common.filters.all}</SelectItem>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
