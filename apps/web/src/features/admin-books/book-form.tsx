'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { useForm, useWatch, type Control } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { CheckboxGroupField, MoneyField, NumberField, TextareaField, TextField } from '@/components/form';
import { BookCover } from '@/components/shared/book-cover';
import { Section } from '@/components/shared/section';
import { Button } from '@/components/ui/button';
import type { Book, CreateBookInput, UpdateBookInput } from '@/lib/api/types';
import { rialsToToman, tomanToMoney } from '@/lib/format';
import { ApiError, applyFieldErrors, getErrorMessage, getFieldErrorMessage } from '@/lib/problem';
import { fa } from '@/messages/fa';
import { useCategories, useCreateBook, useUpdateBook } from './queries';

const t = fa.adminBooks;
const required = getFieldErrorMessage('required');
const tooLong = getFieldErrorMessage('too_long');
const tooSmall = getFieldErrorMessage('too_small');
const tooLarge = getFieldErrorMessage('too_large');
const invalidFormat = getFieldErrorMessage('invalid_format');

const optionalText = (max: number) => z.string().trim().max(max, tooLong);

const optionalInt = (min: number, max: number) =>
  z
    .number()
    .nullable()
    .refine((value) => value === null || Number.isInteger(value), getFieldErrorMessage('invalid_type'))
    .refine((value) => value === null || value >= min, tooSmall)
    .refine((value) => value === null || value <= max, tooLarge);

const schema = z.object({
  title: z.string().trim().min(1, required).max(300, tooLong),
  authors: z
    .string()
    .trim()
    .min(1, required)
    .refine((value) => splitAuthors(value).length >= 1, required)
    .refine((value) => splitAuthors(value).length <= 10, tooLarge),
  isbn: z
    .string()
    .trim()
    .min(1, required)
    .regex(/^97[89]\d{10}$/, invalidFormat),
  description: optionalText(5000),
  categories: z.array(z.string()).min(1, required).max(5, tooLarge),
  publisher: optionalText(200),
  publishedYear: optionalInt(1400, 2100),
  language: z
    .string()
    .trim()
    .min(1, required)
    .regex(/^[a-z]{2}$/, invalidFormat),
  pages: optionalInt(1, 20000),
  priceToman: z
    .number()
    .nullable()
    .refine((value) => value !== null, required)
    .refine((value) => value === null || value > 0, tooSmall)
    .refine((value) => value === null || tomanToMoney(value).amountMinor <= 10_000_000_000, tooLarge),
  coverUrl: z
    .string()
    .trim()
    .max(500, tooLong)
    .refine((value) => value === '' || URL.canParse(value), invalidFormat),
  initialStock: optionalInt(0, 100000),
});

type BookFormValues = z.input<typeof schema>;

function splitAuthors(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
}

function emptyToNull(value: string): string | null {
  return value === '' ? null : value;
}

function toBookFields(values: BookFormValues) {
  return {
    isbn: values.isbn.trim(),
    title: values.title.trim(),
    authors: splitAuthors(values.authors),
    description: emptyToNull(values.description.trim()),
    categories: values.categories,
    publisher: emptyToNull(values.publisher.trim()),
    publishedYear: values.publishedYear,
    language: values.language.trim(),
    pages: values.pages,
    price: tomanToMoney(values.priceToman ?? 0),
    coverUrl: emptyToNull(values.coverUrl.trim()),
  };
}

function toCreateInput(values: BookFormValues): CreateBookInput {
  return { ...toBookFields(values), initialStock: values.initialStock ?? 0 };
}

function toUpdateInput(values: BookFormValues): UpdateBookInput {
  return toBookFields(values);
}

function defaults(book?: Book): BookFormValues {
  return {
    title: book?.title ?? '',
    authors: book?.authors.join('\n') ?? '',
    isbn: book?.isbn ?? '',
    description: book?.description ?? '',
    categories: book?.categories ?? [],
    publisher: book?.publisher ?? '',
    publishedYear: book?.publishedYear ?? null,
    language: book?.language ?? 'en',
    pages: book?.pages ?? null,
    priceToman: book ? rialsToToman(book.price.amountMinor) : null,
    coverUrl: book?.coverUrl ?? '',
    initialStock: book ? null : 0,
  };
}

export function BookForm({ book }: { book?: Book }) {
  const router = useRouter();
  const categories = useCategories();
  const createBook = useCreateBook();
  const updateBook = useUpdateBook(book?.id ?? '');
  const pending = createBook.isPending || updateBook.isPending;
  const form = useForm<BookFormValues>({ resolver: zodResolver(schema), defaultValues: defaults(book) });

  function onError(error: unknown) {
    if (error instanceof ApiError && error.slug === 'isbn-taken') {
      form.setError('isbn', { type: 'server', message: getErrorMessage(error) });
      return;
    }
    if (!applyFieldErrors(error, form, { 'price.amountMinor': 'priceToman' })) {
      toast.error(getErrorMessage(error));
    }
  }

  function onSubmit(values: BookFormValues) {
    if (book) {
      updateBook.mutate(toUpdateInput(values), {
        onSuccess: () => toast.success(t.updated),
        onError,
      });
      return;
    }
    createBook.mutate(toCreateInput(values), {
      onSuccess: () => {
        toast.success(t.created);
        router.push('/admin/books');
      },
      onError,
    });
  }

  return (
    <form method="post" noValidate className="grid items-start gap-4 xl:grid-cols-[1fr_22rem]" onSubmit={form.handleSubmit(onSubmit)}>
      <Section title={t.form.details}>
        <TextField control={form.control} name="title" label={t.form.title} dir="ltr" />
        <TextareaField
          control={form.control}
          name="authors"
          label={t.form.authors}
          description={t.form.authorsHint}
          dir="ltr"
          rows={3}
        />
        <TextareaField control={form.control} name="description" label={t.form.description} dir="auto" rows={6} />
        <CheckboxGroupField
          control={form.control}
          name="categories"
          label={t.form.categories}
          options={(categories.data ?? []).map(({ slug, name }) => ({ value: slug, label: name }))}
        />
        <div className="grid gap-5 sm:grid-cols-2">
          <TextField control={form.control} name="isbn" label={t.form.isbn} dir="ltr" />
          <TextField control={form.control} name="publisher" label={t.form.publisher} dir="ltr" />
          <NumberField control={form.control} name="publishedYear" label={t.form.publishedYear} />
          <NumberField control={form.control} name="pages" label={t.form.pages} />
          <TextField control={form.control} name="language" label={t.form.language} dir="ltr" />
        </div>
      </Section>
      <div className="space-y-4 xl:sticky xl:top-4">
        <Section title={t.form.sale}>
          <MoneyField control={form.control} name="priceToman" label={t.form.price} />
          {!book && <NumberField control={form.control} name="initialStock" label={t.form.initialStock} />}
          <Button type="submit" size="lg" className="w-full" disabled={pending}>
            {book ? t.form.submitEdit : t.form.submitCreate}
          </Button>
        </Section>
        <Section title={t.form.cover}>
          <CoverPreview control={form.control} />
          <TextField control={form.control} name="coverUrl" label={t.form.coverUrl} dir="ltr" />
        </Section>
      </div>
    </form>
  );
}

/** The cover as customers will see it, while the admin types. */
function CoverPreview({ control }: { control: Control<BookFormValues> }) {
  const [title, coverUrl] = useWatch({ control, name: ['title', 'coverUrl'] });
  const url = coverUrl.trim();
  return (
    <div className="bg-lilac flex justify-center rounded-2xl p-6">
      {/* `key`: a new address starts with the drawn cover again. */}
      <BookCover key={url} url={URL.canParse(url) ? url : null} title={title} size="L" className="w-36" />
    </div>
  );
}
