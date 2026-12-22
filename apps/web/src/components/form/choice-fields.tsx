'use client';

import { useController, type FieldValues } from 'react-hook-form';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { FieldFrame, type FieldProps } from './field';

export type Option = { value: string; label: string };
type ChoiceFieldProps<T extends FieldValues> = FieldProps<T> & { options: Option[] };

/** Choose one value from a list. */
export function SelectField<T extends FieldValues>({ control, name, label, description, options }: ChoiceFieldProps<T>) {
  const { field, fieldState } = useController({ control, name });
  return (
    <FieldFrame label={label} description={description} error={fieldState.error?.message}>
      {(aria) => (
        <Select value={field.value ?? ''} onValueChange={field.onChange} name={field.name}>
          <SelectTrigger {...aria} ref={field.ref} onBlur={field.onBlur} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent position="popper">
            {options.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </FieldFrame>
  );
}

/** Choose several values. The form value is an array of strings, e.g. category slugs. */
export function CheckboxGroupField<T extends FieldValues>({
  control,
  name,
  label,
  description,
  options,
}: ChoiceFieldProps<T>) {
  const { field, fieldState } = useController({ control, name });
  const selected: string[] = field.value ?? [];
  return (
    <FieldFrame label={label} description={description} error={fieldState.error?.message}>
      {({ id, ...aria }) => (
        <div id={id} role="group" aria-label={label} {...aria} className="flex flex-wrap gap-x-5 gap-y-2">
          {options.map((option, index) => (
            <label key={option.value} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                ref={index === 0 ? field.ref : undefined}
                className="accent-primary size-4"
                checked={selected.includes(option.value)}
                onBlur={field.onBlur}
                onChange={(event) =>
                  field.onChange(
                    event.target.checked
                      ? [...selected, option.value]
                      : selected.filter((value) => value !== option.value),
                  )
                }
              />
              {option.label}
            </label>
          ))}
        </div>
      )}
    </FieldFrame>
  );
}
