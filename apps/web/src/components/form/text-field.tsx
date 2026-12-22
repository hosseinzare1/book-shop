'use client';

import type { ComponentProps } from 'react';
import { useController, type FieldValues } from 'react-hook-form';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { FieldFrame, type FieldProps } from './field';

type InputProps = Pick<ComponentProps<'input'>, 'type' | 'dir' | 'autoComplete' | 'placeholder'>;

/** One line of text. Use dir="ltr" for English values such as an email, ISBN or URL. */
export function TextField<T extends FieldValues>({
  control,
  name,
  label,
  description,
  ...inputProps
}: FieldProps<T> & InputProps) {
  const { field, fieldState } = useController({ control, name });
  return (
    <FieldFrame label={label} description={description} error={fieldState.error?.message}>
      {(aria) => <Input {...inputProps} {...aria} {...field} value={field.value ?? ''} />}
    </FieldFrame>
  );
}

/** Several lines of text. */
export function TextareaField<T extends FieldValues>({
  control,
  name,
  label,
  description,
  ...textareaProps
}: FieldProps<T> & Pick<ComponentProps<'textarea'>, 'dir' | 'rows' | 'placeholder'>) {
  const { field, fieldState } = useController({ control, name });
  return (
    <FieldFrame label={label} description={description} error={fieldState.error?.message}>
      {(aria) => <Textarea {...textareaProps} {...aria} {...field} value={field.value ?? ''} />}
    </FieldFrame>
  );
}
