import type { FieldValues, Path, UseFormReturn } from 'react-hook-form';
import { ApiError, getFieldErrorMessage } from './problem';

/**
 * Shows the API's field errors next to the matching form fields.
 * `fieldNames` maps an API field to a form field when the names differ,
 * e.g. `{ 'price.amountMinor': 'priceToman' }`.
 *
 * Returns true when every error was shown in the form. Otherwise show a toast as well.
 */
export function applyFieldErrors<T extends FieldValues>(
  error: unknown,
  form: UseFormReturn<T>,
  fieldNames: Record<string, Path<T>> = {},
): boolean {
  const errors = error instanceof ApiError ? (error.problem?.errors ?? []) : [];
  const formFields = Object.keys(form.getValues());
  let allShown = errors.length > 0;

  for (const { field, code } of errors) {
    // "authors[0]" -> "authors.0", the way react-hook-form writes paths.
    const name = fieldNames[field] ?? field.replace(/\[(\d+)\]/g, '.$1');
    if (formFields.includes(name.split('.')[0] ?? '')) {
      form.setError(name as Path<T>, { type: code, message: getFieldErrorMessage(code) });
    } else {
      allShown = false;
    }
  }
  return allShown;
}
