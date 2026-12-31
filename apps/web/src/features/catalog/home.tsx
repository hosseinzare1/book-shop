'use client';

import { ArrowLeft, Mail, PackageSearch, RotateCcw, Truck } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { BookCover } from '@/components/shared/book-cover';
import { ErrorState } from '@/components/shared/states';
import { Button } from '@/components/ui/button';
import type { ListBooksParams } from '@/lib/api/books';
import type { Book, Category } from '@/lib/api/types';
import { formatMoney, formatNumber } from '@/lib/format';
import { cn } from '@/lib/utils';
import { fa } from '@/messages/fa';
import { BookGrid, BookGridSkeleton } from './book-grid';
import { BookShelf, SHELF_SIZE } from './book-shelf';
import { categoryStyle } from './category-style';
import { useBooks, useCategories } from './queries';

const t = fa.shop.home;
const newest: ListBooksParams = { sort: 'newest', inStock: true };
const cheapest: ListBooksParams = { sort: 'price_asc', inStock: true };

export function Home() {
  const categories = (useCategories().data ?? []).filter((category) => category.bookCount > 0);

  return (
    <div className="space-y-12 md:space-y-16">
      <div className="space-y-4">
        <Showcase categories={categories} />
        <CategoryRail categories={categories} />
      </div>
      <BookShelf title={t.newest} params={newest} allHref="/books" />
      <BookShelf title={t.bestSellers} params={{ sort: 'bestselling' }} allHref="/books?sort=bestselling" soldOnly />
      <Spotlight category={categories[4] ?? categories[0]} />
      {categories.length > 0 && <Explore categories={categories.slice(0, 6)} />}
      <Authors />
      <BookShelf title={t.budgetTile} params={cheapest} allHref="/books?sort=price_asc" />
      <Benefits />
    </div>
  );
}

/** The first screen: colour blocks of different sizes, each with real books. */
function Showcase({ categories }: { categories: Category[] }) {
  // The same requests as the shelves below, so each is sent only once.
  const fresh = useBooks({ ...newest, limit: SHELF_SIZE }).data?.items;
  const cheap = useBooks({ ...cheapest, limit: SHELF_SIZE }).data?.items;
  const [first, second, third] = categories;

  return (
    <section className="grid grid-cols-2 gap-3 md:gap-4 lg:auto-rows-[17rem] lg:grid-cols-4">
      <div className="bg-primary text-primary-foreground relative isolate col-span-2 flex min-h-[30rem] flex-col items-start overflow-hidden rounded-[2rem] p-6 md:p-10 lg:row-span-2">
        <span aria-hidden className="absolute -end-24 -bottom-28 -z-10 size-96 rounded-full bg-white/10" />
        <span aria-hidden className="bg-highlight absolute -end-10 -bottom-36 -z-10 size-72 rounded-full" />
        <span className="rounded-full bg-white/15 px-4 py-1 text-sm font-semibold">{t.kicker}</span>
        <h1 className="font-display mt-4 text-4xl leading-[1.25] font-black md:text-6xl md:leading-[1.2]">{t.title}</h1>
        <p className="mt-3 text-base md:text-lg">{t.description}</p>
        <Button asChild size="lg" className="text-foreground hover:bg-highlight mt-5 bg-white">
          <Link href="/books">
            {t.browse}
            <ArrowLeft aria-hidden />
          </Link>
        </Button>
        <CategoryCovers category={first} />
      </div>
      <Tile href="/books" title={t.freshTile} books={fresh?.slice(2, 5)} color="bg-sun" />
      <Tile
        href="/books?sort=price_asc"
        title={t.budgetTile}
        text={cheap?.[0] && t.budgetFrom(formatMoney(cheap[0].price))}
        books={cheap?.slice(0, 3)}
        color="bg-coral"
      />
      {second && <CategoryTile category={second} color="bg-mint" />}
      {third && <CategoryTile category={third} color="bg-lilac" />}
    </section>
  );
}

/** Decoration. The same books are links in the "explore" section. */
function CategoryCovers({ category }: { category?: Category }) {
  const books = useCategoryBooks(category).data?.items ?? [];
  return (
    <div aria-hidden className="absolute inset-x-0 -bottom-16 -z-10 flex items-end justify-end gap-3 pe-6 md:-bottom-20 md:gap-4 md:pe-10">
      {books.slice(1, 5).map((book, index) => (
        <BookCover
          key={book.id}
          url={book.coverUrl}
          title={book.title}
          size="L"
          className={cn('w-24 md:w-32', ['-rotate-6', 'mb-8 rotate-3', '-rotate-2', 'mb-5 rotate-6'][index])}
        />
      ))}
    </div>
  );
}

function CategoryTile({ category, color }: { category: Category; color: string }) {
  const books = useCategoryBooks(category).data?.items;
  return (
    <Tile
      href={`/books?category=${category.slug}`}
      title={category.name}
      text={t.bookCount(formatNumber(category.bookCount))}
      books={books?.slice(0, 3)}
      color={color}
    />
  );
}

type TileProps = { href: string; title: string; text?: string; books?: Book[]; color: string };

function Tile({ href, title, text, books = [], color }: TileProps) {
  return (
    <Link
      href={href}
      className={cn(
        'group focus-visible:ring-ring relative isolate flex min-h-60 flex-col overflow-hidden rounded-[2rem] p-5 sm:min-h-80 lg:min-h-0 outline-none focus-visible:ring-2 focus-visible:ring-offset-2',
        color,
      )}
    >
      <span className="flex items-start justify-between gap-2">
        <span className="font-display text-xl leading-tight font-black md:text-2xl">{title}</span>
        <span className="group-hover:bg-foreground group-hover:text-background hidden size-9 shrink-0 items-center justify-center rounded-full bg-white/70 sm:flex transition-colors">
          <ArrowLeft className="size-4" aria-hidden />
        </span>
      </span>
      {text && <span className="mt-1 text-sm font-semibold">{text}</span>}
      <span aria-hidden className="absolute inset-x-0 -bottom-7 -z-10 flex items-end justify-center">
        {books.map((book, index) => (
          <BookCover
            key={book.id}
            url={book.coverUrl}
            title={book.title}
            size="L"
            className={cn(
              'w-[36%] transition-transform duration-300 group-hover:-translate-y-3',
              ['z-0 -me-4 rotate-6', 'z-10 mb-3', 'z-0 -ms-4 -rotate-6'][index],
            )}
          />
        ))}
      </span>
    </Link>
  );
}

function CategoryRail({ categories }: { categories: Category[] }) {
  return (
    <nav id="categories" aria-label={t.categories}>
      <ul className="shelf-scroll -mx-4 flex scroll-px-4 gap-3 px-4 lg:grid lg:grid-cols-5 xl:grid-cols-10">
        {categories.map(({ slug, name, bookCount }) => {
          const { Icon, color } = categoryStyle(slug);
          return (
            <li key={slug} className="w-32 shrink-0 snap-start lg:w-auto">
              <Link
                href={`/books?category=${slug}`}
                className="group bg-card focus-visible:ring-ring flex h-full flex-col items-center gap-1 rounded-3xl p-3 text-center outline-none hover:shadow-lg hover:shadow-black/8 focus-visible:ring-2"
              >
                <span className={cn('mb-1 flex size-12 items-center justify-center rounded-2xl transition-transform group-hover:scale-110', color)}>
                  <Icon className="size-6" aria-hidden />
                </span>
                <span className="text-sm font-bold">{name}</span>
                <span className="text-muted-foreground text-xs">{t.bookCount(formatNumber(bookCount))}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** One book in full, with its description. */
function Spotlight({ category }: { category?: Category }) {
  const book = useCategoryBooks(category).data?.items.find(({ description, coverUrl }) => description && coverUrl);
  if (!book) return null;
  return (
    <section className="bg-foreground text-background relative isolate grid items-center gap-8 overflow-hidden rounded-[2rem] p-6 md:grid-cols-[18rem_1fr] md:gap-14 md:p-12">
      <span aria-hidden className="bg-primary absolute -start-32 top-1/2 -z-10 size-[30rem] -translate-y-1/2 rounded-full" />
      <BookCover url={book.coverUrl} title={book.title} size="L" className="mx-auto w-44 -rotate-3 md:w-64" />
      <div className="space-y-4">
        <p className="text-highlight font-bold">{t.spotlight}</p>
        <h2 dir="auto" className="text-page-start font-display text-3xl font-black md:text-5xl">{book.title}</h2>
        <p dir="auto" className="text-page-start text-background/75">{book.authors.join(', ')}</p>
        <p dir="auto" className="line-clamp-4 max-w-3xl leading-8">{book.description}</p>
        <div className="flex flex-wrap items-center gap-5 pt-2">
          <Button asChild size="lg" className="bg-highlight text-highlight-foreground hover:bg-white">
            <Link href={`/books/${book.id}`}>{t.spotlightLink}</Link>
          </Button>
          <span className="text-xl font-extrabold">{formatMoney(book.price)}</span>
        </div>
      </div>
    </section>
  );
}

/** Categories as buttons, with their books right below. */
function Explore({ categories }: { categories: Category[] }) {
  const [slug, setSlug] = useState(categories[0]!.slug);
  const selected = categories.find((category) => category.slug === slug) ?? categories[0]!;
  const books = useCategoryBooks(selected);

  return (
    <section aria-label={t.explore} className="space-y-5">
      <h2 className="font-display text-2xl font-extrabold md:text-3xl">{t.explore}</h2>
      <div className="shelf-scroll -mx-4 flex scroll-px-4 gap-2 px-4">
        {categories.map((category) => {
          const { Icon } = categoryStyle(category.slug);
          const active = category === selected;
          return (
            <Button
              key={category.slug}
              variant={active ? 'default' : 'ghost'}
              aria-pressed={active}
              className={cn('h-11 shrink-0 rounded-full', !active && 'bg-card')}
              onClick={() => setSlug(category.slug)}
            >
              <Icon aria-hidden />
              {category.name}
            </Button>
          );
        })}
      </div>
      {books.error && !books.data ? (
        <ErrorState error={books.error} onRetry={() => void books.refetch()} />
      ) : books.data ? (
        <div aria-busy={books.isFetching} className={cn('transition-opacity', books.isPlaceholderData && 'opacity-60')}>
          <BookGrid books={books.data.items.slice(0, 10)} />
        </div>
      ) : (
        <BookGridSkeleton count={10} />
      )}
      <div className="text-center">
        <Button asChild variant="outline" size="lg">
          <Link href={`/books?category=${selected.slug}`}>
            {t.seeAll}: {selected.name}
          </Link>
        </Button>
      </div>
    </section>
  );
}

/** Names of authors in stock, running past. It stops under the mouse and with the keyboard. */
function Authors() {
  const books = useBooks({ ...newest, limit: SHELF_SIZE }).data?.items ?? [];
  const authors = [...new Set(books.map((book) => book.authors[0]!))];
  if (authors.length < 5) return null;
  return (
    <section aria-label={t.authors} className="bg-lilac overflow-hidden rounded-[2rem] py-6">
      <div className="marquee flex">
        {[false, true].map((copy) => (
          <ul key={String(copy)} aria-hidden={copy} className="flex shrink-0 items-center">
            {authors.map((author) => (
              <li key={author} className="flex items-center">
                <Link
                  href={`/books?q=${encodeURIComponent(author)}`}
                  tabIndex={copy ? -1 : undefined}
                  prefetch={false}
                  className="font-display hover:text-primary px-6 text-2xl font-black whitespace-nowrap md:text-4xl"
                >
                  <bdi>{author}</bdi>
                </Link>
                <span aria-hidden className="bg-foreground size-2.5 rounded-full" />
              </li>
            ))}
          </ul>
        ))}
      </div>
    </section>
  );
}

const benefitIcons = [Truck, PackageSearch, Mail, RotateCcw];

function Benefits() {
  return (
    <ul className="grid grid-cols-2 gap-3 md:gap-4 lg:grid-cols-4">
      {t.benefits.map(({ title, text }, index) => {
        const Icon = benefitIcons[index]!;
        return (
          <li key={title} className="bg-card flex flex-col gap-3 rounded-3xl p-5 sm:flex-row sm:items-center">
            <span className="bg-primary/10 text-primary flex size-12 shrink-0 items-center justify-center rounded-2xl">
              <Icon className="size-6" aria-hidden />
            </span>
            <span>
              <span className="block font-bold">{title}</span>
              <span className="text-muted-foreground block text-sm">{text}</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function useCategoryBooks(category?: Category) {
  return useBooks({ category: category?.slug, inStock: true, limit: SHELF_SIZE }, { enabled: Boolean(category) });
}
