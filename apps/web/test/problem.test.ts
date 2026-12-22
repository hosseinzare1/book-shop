import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { UseFormReturn } from 'react-hook-form';
import { describe, expect, it, vi } from 'vitest';
import { fieldErrorMessages, problemMessages, unknownErrorMessage } from '@/messages/fa/errors';
import { applyFieldErrors, getErrorMessage } from '@/lib/problem';
import { PROBLEM_BASE, toApiError } from '@/lib/problem/problem';

const problem = (slug: string, errors?: object[]) => ({
  type: PROBLEM_BASE + slug,
  title: 'English title',
  detail: 'English detail',
  status: 422,
  errors,
});

describe('error messages', () => {
  it('has a Persian text for every slug and code in docs/api/README.md', () => {
    const docs = readFileSync(path.join(import.meta.dirname, '../../../docs/api/README.md'), 'utf8');
    const section = (from: string, to: string) => docs.slice(docs.indexOf(from), docs.indexOf(to));
    const slugs = [...section('### Problem types', '### Field error codes').matchAll(/^\| `([a-z-]+)` \|/gm)];
    const codeRows = [...section('### Field error codes', '## JWT access token').matchAll(/^\| (`[^|]+) \|/gm)];
    const codes = codeRows.flatMap(([, cell]) => [...cell!.matchAll(/`([a-z_]+)`/g)].map(([, code]) => code!));

    expect(slugs.length).toBeGreaterThan(20);
    expect(codes.length).toBeGreaterThanOrEqual(10);
    for (const [, slug] of slugs) expect(problemMessages, slug).toHaveProperty(slug!);
    for (const code of codes) expect(fieldErrorMessages, code).toHaveProperty(code);
  });

  it('never shows the English text of the API', () => {
    expect(getErrorMessage(toApiError(problem('isbn-taken'), 409))).toBe(problemMessages['isbn-taken']);
    expect(getErrorMessage(toApiError(problem('brand-new-slug'), 409))).toBe(unknownErrorMessage);
    expect(getErrorMessage(toApiError('<html>Bad gateway</html>', 502))).toBe(problemMessages['service-unavailable']);
    expect(getErrorMessage(new Error('boom'))).toBe(unknownErrorMessage);
  });
});

describe('applyFieldErrors', () => {
  const values = { title: '', priceToman: null, authors: [] };
  const fakeForm = () => {
    const setError = vi.fn();
    return { setError, form: { getValues: () => values, setError } as unknown as UseFormReturn<typeof values> };
  };

  it('puts Persian messages on matching, renamed and array fields', () => {
    const { form, setError } = fakeForm();
    const error = toApiError(
      problem('validation-error', [
        { field: 'title', code: 'required', message: 'x' },
        { field: 'price.amountMinor', code: 'too_large', message: 'x' },
        { field: 'authors[0]', code: 'too_long', message: 'x' },
      ]),
      422,
    );
    expect(applyFieldErrors(error, form, { 'price.amountMinor': 'priceToman' })).toBe(true);
    expect(setError).toHaveBeenCalledWith('title', { type: 'required', message: fieldErrorMessages.required });
    expect(setError).toHaveBeenCalledWith('priceToman', { type: 'too_large', message: fieldErrorMessages.too_large });
    expect(setError).toHaveBeenCalledWith('authors.0', { type: 'too_long', message: fieldErrorMessages.too_long });
  });

  it('returns false when something was not shown, so the caller shows a toast', () => {
    const { form } = fakeForm();
    const unknown = toApiError(problem('validation-error', [{ field: 'other', code: 'required', message: 'x' }]), 422);
    expect(applyFieldErrors(unknown, form)).toBe(false);
    expect(applyFieldErrors(toApiError(problem('isbn-taken'), 409), form)).toBe(false);
  });
});
