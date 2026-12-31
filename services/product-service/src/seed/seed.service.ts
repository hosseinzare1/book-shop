import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Injectable, Logger } from '@nestjs/common';
import { AnyBulkWriteOperation } from 'mongoose';
import { slugify } from '../books/book-query';
import { CacheService } from '../cache/cache.service';
import { uuidv7 } from '../ids/uuidv7';
import { MongoService } from '../mongo/mongo.service';
import { BookDoc, CURRENCY, CategoryDoc } from '../mongo/schemas';

/** One entry of scripts/seed/books.json (written by scripts/seed/fetch-openlibrary.ts). */
export interface SeedBook {
  isbn: string;
  openLibraryId: string | null;
  title: string;
  authors: string[];
  description: string | null;
  categories: string[];
  publisher: string | null;
  publishedYear: number | null;
  language: string;
  pages: number | null;
  price: { amountMinor: number; currency: string };
  stock: number;
  coverUrl: string | null;
}

export interface SeedCategory {
  slug: string;
  name: string;
  sortOrder: number;
}

export interface SeedResult {
  categories: number;
  inserted: number;
  updated: number;
}

/**
 * Loads the committed catalog into product_db. Idempotent (upsert by ISBN / slug), so it can be
 * run again at any time: book details and prices are refreshed, but a book's ID, slug and STOCK
 * are only set when it is first inserted (re-seeding never undoes sales or admin changes).
 * Books without a `soldCount` get it once from the committed reservations.
 */
@Injectable()
export class SeedService {
  private readonly logger = new Logger(SeedService.name);

  constructor(
    private readonly mongo: MongoService,
    private readonly cache: CacheService,
  ) {}

  async seedFromDir(dir: string): Promise<SeedResult> {
    const categories = JSON.parse(readFileSync(join(dir, 'categories.json'), 'utf8')) as SeedCategory[];
    const books = JSON.parse(readFileSync(join(dir, 'books.json'), 'utf8')) as SeedBook[];
    return this.seed(categories, books);
  }

  async seed(categories: SeedCategory[], books: SeedBook[]): Promise<SeedResult> {
    await this.mongo.categories.bulkWrite(
      categories.map(
        (c): AnyBulkWriteOperation<CategoryDoc> => ({
          updateOne: { filter: { _id: c.slug }, update: { $set: { name: c.name, sortOrder: c.sortOrder } }, upsert: true },
        }),
      ),
    );

    const known = new Set(categories.map((c) => c.slug));
    const now = new Date();
    const slugs = await this.slugsFor(books);
    const ops = books.map((b): AnyBulkWriteOperation<BookDoc> => {
      const unknown = b.categories.filter((c) => !known.has(c));
      if (unknown.length) throw new Error(`book ${b.isbn}: unknown categories ${unknown.join(', ')}`);
      return {
        updateOne: {
          filter: { isbn: b.isbn },
          update: {
            $set: {
              openLibraryId: b.openLibraryId,
              title: b.title,
              authors: b.authors,
              description: b.description,
              categories: b.categories,
              publisher: b.publisher,
              publishedYear: b.publishedYear,
              language: b.language,
              pages: b.pages,
              price: { amountMinor: b.price.amountMinor, currency: CURRENCY },
              coverUrl: b.coverUrl,
              updatedAt: now,
            },
            $setOnInsert: {
              _id: uuidv7(),
              slug: slugs.get(b.isbn)!,
              stock: { available: b.stock, reserved: 0 },
              soldCount: 0,
              deletedAt: null,
              createdAt: now,
            },
          },
          upsert: true,
        },
      };
    });
    // timestamps: false -> Mongoose must not add its own createdAt/updatedAt to these updates.
    const res = await this.mongo.books.bulkWrite(ops, { ordered: false, timestamps: false });
    await this.backfillSoldCount();
    await this.cache.bumpGeneration();
    const result = { categories: categories.length, inserted: res.upsertedCount, updated: res.matchedCount };
    this.logger.log(result, 'catalog seeded');
    return result;
  }

  /** Fills in `soldCount` for books stored before it existed. An existing value is never changed. */
  private async backfillSoldCount(): Promise<void> {
    const sold = await this.mongo.reservations.aggregate<{ _id: string; quantity: number }>([
      { $match: { status: 'COMMITTED' } },
      { $unwind: '$items' },
      { $group: { _id: '$items.bookId', quantity: { $sum: '$items.quantity' } } },
    ]);
    const missing = { soldCount: { $exists: false } };
    if (sold.length) {
      await this.mongo.books.bulkWrite(
        sold.map((s): AnyBulkWriteOperation<BookDoc> => ({
          updateOne: { filter: { _id: s._id, ...missing }, update: { $set: { soldCount: s.quantity } } },
        })),
        { timestamps: false },
      );
    }
    await this.mongo.books.updateMany(missing, { $set: { soldCount: 0 } }, { timestamps: false });
  }

  /** A unique slug per new book: the title's slug, or title + ISBN tail when it is taken. */
  private async slugsFor(books: SeedBook[]): Promise<Map<string, string>> {
    const existing = await this.mongo.books.find({}, { slug: 1, isbn: 1 }).lean<Pick<BookDoc, 'slug' | 'isbn'>[]>();
    const taken = new Set(existing.map((b) => b.slug));
    const out = new Map(existing.map((b) => [b.isbn, b.slug]));
    for (const b of books) {
      if (out.has(b.isbn)) continue;
      let slug = slugify(b.title);
      if (taken.has(slug)) slug = `${slug}-${b.isbn.slice(-6)}`;
      taken.add(slug);
      out.set(b.isbn, slug);
    }
    return out;
  }
}
