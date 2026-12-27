import { Inject, Injectable, Logger } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { CacheService } from '../cache/cache.service';
import { Problems } from '../common/problem/problem';
import { APP_CONFIG, AppConfig } from '../config/config';
import { uuidv7 } from '../ids/uuidv7';
import { MongoService, isDuplicateKey } from '../mongo/mongo.service';
import { BookDoc, CURRENCY } from '../mongo/schemas';
import { buildBookQuery, slugify } from './book-query';
import { BookDto, BookPageDto, CreateBookRequest, ListBooksQuery, UpdateBookRequest, toBookDto } from './dto/book.dto';
import { ProductProblems } from './problems';

const SLUG_ATTEMPTS = 5;

/** Catalog rules: search, CRUD with soft delete, admin stock adjustment, cache invalidation. */
@Injectable()
export class BooksService {
  private readonly logger = new Logger(BooksService.name);

  constructor(
    private readonly mongo: MongoService,
    private readonly cache: CacheService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  // ---------------------------------------------------------------------------- reads

  async list(query: ListBooksQuery): Promise<BookPageDto> {
    if (query.minPrice !== undefined && query.maxPrice !== undefined && query.minPrice > query.maxPrice) {
      throw Problems.validation([{ field: 'maxPrice', code: 'too_small', message: 'must be at least minPrice' }]);
    }
    // Only the first pages are cached: they get almost all the traffic.
    const cacheable = query.page <= this.config.cache.listMaxPage;
    const key = cacheable ? this.cache.listKey(await this.cache.generation(), { ...query }) : undefined;
    if (key) {
      const hit = await this.cache.get<BookPageDto>('book_list', key);
      return hit ?? this.cache.load(key, this.config.cache.listTtlSeconds, () => this.readPage(query));
    }
    return this.readPage(query);
  }

  private async readPage(query: ListBooksQuery): Promise<BookPageDto> {
    const { filter, sort, projection } = buildBookQuery(query);
    const [docs, total] = await Promise.all([
      this.mongo.books
        .find(filter, projection)
        .sort(sort)
        .skip((query.page - 1) * query.limit)
        .limit(query.limit)
        .lean<BookDoc[]>(),
      this.mongo.books.countDocuments(filter),
    ]);
    return { items: docs.map(toBookDto), page: query.page, limit: query.limit, total };
  }

  async get(id: string): Promise<BookDto> {
    const key = this.cache.bookKey(id);
    const hit = await this.cache.get<BookDto>('book', key);
    if (hit) return hit;
    return this.cache.load(key, this.config.cache.bookTtlSeconds, async () => {
      const doc = await this.mongo.books.findOne({ _id: id, deletedAt: null }).lean<BookDoc>();
      if (!doc) throw ProductProblems.bookNotFound();
      return toBookDto(doc);
    });
  }

  // --------------------------------------------------------------------------- writes

  async create(req: CreateBookRequest): Promise<BookDto> {
    await this.assertCategoriesExist(req.categories);
    const base = slugify(req.title);
    const doc: Omit<BookDoc, 'slug' | 'createdAt' | 'updatedAt'> = {
      _id: uuidv7(),
      isbn: req.isbn,
      openLibraryId: req.openLibraryId ?? null,
      title: req.title,
      authors: req.authors,
      description: req.description ?? null,
      categories: req.categories,
      publisher: req.publisher ?? null,
      publishedYear: req.publishedYear ?? null,
      language: req.language ?? 'en',
      pages: req.pages ?? null,
      price: { amountMinor: req.price.amountMinor, currency: CURRENCY },
      stock: { available: req.initialStock ?? 0, reserved: 0 },
      coverUrl: req.coverUrl ?? null,
      deletedAt: null,
    };
    // The slug is unique: on a clash ("dune" exists) add a short random suffix and try again.
    for (let attempt = 0; attempt < SLUG_ATTEMPTS; attempt++) {
      const slug = attempt === 0 ? base : `${base}-${randomBytes(3).toString('hex')}`;
      try {
        const created = await this.mongo.books.create({ ...doc, slug });
        await this.cache.bumpGeneration();
        this.logger.log({ bookId: created._id, isbn: created.isbn }, 'book created');
        return toBookDto(created.toObject());
      } catch (e) {
        if (isDuplicateKey(e, 'isbn_unique')) throw ProductProblems.isbnTaken(req.isbn);
        if (!isDuplicateKey(e, 'slug_unique')) throw e;
      }
    }
    throw new Error(`could not find a free slug for "${base}"`);
  }

  async update(id: string, req: UpdateBookRequest): Promise<BookDto> {
    const changes = Object.fromEntries(Object.entries(req).filter(([, v]) => v !== undefined));
    if (Object.keys(changes).length === 0) {
      throw Problems.validation([{ field: 'body', code: 'required', message: 'send at least one field to change' }]);
    }
    if (req.categories) await this.assertCategoriesExist(req.categories);
    if (req.price) changes.price = { amountMinor: req.price.amountMinor, currency: CURRENCY };
    // The slug is kept when the title changes: links to the book keep working.
    let doc: BookDoc | null;
    try {
      doc = await this.mongo.books
        .findOneAndUpdate({ _id: id, deletedAt: null }, { $set: changes }, { returnDocument: 'after', runValidators: true })
        .lean<BookDoc>();
    } catch (e) {
      if (isDuplicateKey(e, 'isbn_unique')) throw ProductProblems.isbnTaken(String(req.isbn));
      throw e;
    }
    if (!doc) throw ProductProblems.bookNotFound();
    await this.invalidate([id], true);
    this.logger.log({ bookId: id, fields: Object.keys(changes) }, 'book updated');
    return toBookDto(doc);
  }

  async remove(id: string): Promise<void> {
    const res = await this.mongo.books.updateOne({ _id: id, deletedAt: null }, { $set: { deletedAt: new Date() } });
    if (res.matchedCount === 0) throw ProductProblems.bookNotFound();
    await this.invalidate([id], true);
    this.logger.log({ bookId: id }, 'book deleted (soft)');
  }

  /**
   * One atomic update: `available += delta`, and for a removal only if enough copies are
   * available (the filter), so two admins can never push the stock below zero.
   */
  async adjustStock(id: string, delta: number, reason: string | undefined, userId: string): Promise<BookDto> {
    const filter: Record<string, unknown> = { _id: id, deletedAt: null };
    if (delta < 0) filter['stock.available'] = { $gte: -delta };
    const doc = await this.mongo.books
      .findOneAndUpdate(filter, { $inc: { 'stock.available': delta } }, { returnDocument: 'after' })
      .lean<BookDoc>();
    if (!doc) {
      const current = await this.mongo.books.findOne({ _id: id, deletedAt: null }, { stock: 1 }).lean<BookDoc>();
      if (!current) throw ProductProblems.bookNotFound();
      throw ProductProblems.insufficientStock(-delta, current.stock.available);
    }
    await this.invalidate([id], false);
    this.logger.log({ bookId: id, userId, delta, reason: reason ?? null, available: doc.stock.available }, 'stock adjusted');
    return toBookDto(doc);
  }

  // -------------------------------------------------------------------------- helpers

  /**
   * Drops the cached copies of these books. `catalogChanged` also makes every cached search
   * page stale (title, price, category or deletion changed). Pure stock changes don't: search
   * pages may show a stock up to CACHE_LIST_TTL_SECONDS old, the book page is always fresh.
   */
  async invalidate(bookIds: string[], catalogChanged: boolean): Promise<void> {
    await this.cache.del(...bookIds.map((id) => this.cache.bookKey(id)));
    if (catalogChanged) await this.cache.bumpGeneration();
  }

  private async assertCategoriesExist(slugs: string[]): Promise<void> {
    const found = new Set(
      (await this.mongo.categories.find({ _id: { $in: slugs } }, { _id: 1 }).lean()).map((c) => c._id),
    );
    const index = slugs.findIndex((s) => !found.has(s));
    if (index >= 0) throw ProductProblems.unknownCategory(`categories.${index}`, slugs[index]);
  }
}
