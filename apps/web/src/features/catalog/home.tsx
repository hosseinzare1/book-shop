'use client';

import Link from 'next/link';
import { ErrorState, LoadingState } from '@/components/shared/states';
import { Button } from '@/components/ui/button';
import { fa } from '@/messages/fa';
import { BookGrid } from './book-grid';
import { useBooks, useCategories } from './queries';

export function Home() {
  const t = fa.shop.home;
  const books = useBooks({ sort: 'newest', inStock: true, limit: 8 });
  const categories = useCategories();

  return (
    <>
      <section className="bg-accent text-accent-foreground space-y-3 rounded-xl px-6 py-10 text-center">
        <h1 className="text-2xl font-bold md:text-3xl">{t.title}</h1>
        <p>{t.description}</p>
        <Button asChild>
          <Link href="/books">{t.browse}</Link>
        </Button>
      </section>

      {categories.data && (
        <section className="space-y-3">
          <h2 className="text-lg font-bold">{t.categories}</h2>
          <ul className="flex flex-wrap gap-2">
            {categories.data.map((category) => (
              <li key={category.slug}>
                <Button asChild variant="outline" size="sm">
                  <Link href={`/books?category=${category.slug}`}>{category.name}</Link>
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="space-y-3">
        <h2 className="text-lg font-bold">{t.newest}</h2>
        {books.isPending && <LoadingState />}
        {books.error && <ErrorState error={books.error} onRetry={() => void books.refetch()} />}
        {books.data && <BookGrid books={books.data.items} />}
      </section>
    </>
  );
}
