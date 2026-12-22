'use client';

import { useState } from 'react';
import { useController, type FieldValues } from 'react-hook-form';
import { Input } from '@/components/ui/input';
import { formatNumber, parseNumber } from '@/lib/format';
import { fa } from '@/messages/fa';
import { FieldFrame, type FieldProps } from './field';

type NumberFieldProps<T extends FieldValues> = FieldProps<T> & {
  /** Text after the number, e.g. "صفحه". */
  unit?: string;
};

/**
 * A number. The admin can type Persian or English digits. The form value is a number,
 * `null` when the box is empty, or `NaN` when the text is not a number (zod rejects it).
 */
export function NumberField<T extends FieldValues>({ control, name, label, description, unit }: NumberFieldProps<T>) {
  const { field, fieldState } = useController({ control, name });
  const [text, setText] = useState(() => toText(field.value));
  const [lastValue, setLastValue] = useState<unknown>(field.value);

  // The form set a new value itself, e.g. with form.reset().
  if (!Object.is(field.value, lastValue)) {
    setLastValue(field.value);
    if (!Object.is(field.value, toValue(text))) setText(toText(field.value));
  }

  return (
    <FieldFrame label={label} description={description} error={fieldState.error?.message}>
      {(aria) => (
        <div className="flex items-center gap-2">
          <Input
            {...aria}
            ref={field.ref}
            name={field.name}
            inputMode="numeric"
            autoComplete="off"
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              field.onChange(toValue(event.target.value));
            }}
            onBlur={() => {
              setText(toText(field.value) || text);
              field.onBlur();
            }}
          />
          {unit && <span className="text-muted-foreground shrink-0 text-sm">{unit}</span>}
        </div>
      )}
    </FieldFrame>
  );
}

/** A price in Toman. Convert it with `tomanToMoney()` before sending it to the API. */
export function MoneyField<T extends FieldValues>(props: FieldProps<T>) {
  return <NumberField {...props} unit={fa.common.currency} />;
}

function toText(value: unknown): string {
  return typeof value === 'number' && !Number.isNaN(value) ? formatNumber(value) : '';
}

function toValue(text: string): number | null {
  return text.trim() === '' ? null : (parseNumber(text) ?? NaN);
}
