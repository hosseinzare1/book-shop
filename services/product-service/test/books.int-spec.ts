/**
 * Integration test of the REST API: the real app (modules, guards, filter, pipes) against a
 * real MongoDB and Redis started by Testcontainers. Covers search/filter/sort/pagination, admin
 * CRUD, atomic stock adjustment under concurrency, the seed command, and the cache: hits,
 * invalidation, and the fallback to MongoDB when Redis dies (last test).
 */
import request from 'supertest';
import { App } from 'supertest/types';
import { CacheService } from '../src/cache/cache.service';
import { MetricsService } from '../src/common/metrics/metrics.service';
import { SeedService } from '../src/seed/seed.service';
import { CATEGORIES, TestEnv, startTestApp } from './helpers/app';

jest.setTimeout(180_000);

describe('product-service REST (integration)', () => {
  let env: TestEnv;
  let http: App;
  let admin: { Authorization: string };

  beforeAll(async () => {
    env = await startTestApp();
    http = env.app.getHttpServer();
    admin = { Authorization: `Bearer ${await env.token('admin')}` };
  });

  afterAll(async () => {
    await env?.close();
  });

  let isbnSeq = 100000000;
  /** A valid ISBN-13 (unique per call). */
  function nextIsbn(): string {
    const core = '978' + String(isbnSeq++);
    const sum = [...core].reduce((s, d, i) => s + Number(d) * (i % 2 === 0 ? 1 : 3), 0);
    return core + ((10 - (sum % 10)) % 10);
  }

  async function createBook(overrides: Record<string, unknown> = {}) {
    const res = await request(http)
      .post('/books')
      .set(admin)
      .send({
        isbn: nextIsbn(),
        title: 'Dune',
        authors: ['Frank Herbert'],
        description: 'A desert planet, a noble family and the spice that controls the universe.',
        categories: ['science-fiction'],
        price: { amountMinor: 4500000, currency: 'IRR' },
        initialStock: 5,
        ...overrides,
      })
      .expect(201);
    return res.body as { id: string; slug: string; isbn: string; stock: { available: number; reserved: number } };
  }

  const counter = async (name: string, labels: Record<string, string>) => {
    const metric = await env.app.get(MetricsService).registry.getSingleMetric(name)!.get();
    return metric.values.find((v) => Object.entries(labels).every(([k, val]) => v.labels[k] === val))?.value ?? 0;
  };

  describe('admin CRUD', () => {
    it('creates a book with Location, unique slug and initial stock', async () => {
      const res = await request(http)
        .post('/books')
        .set(admin)
        .send({ isbn: nextIsbn(), title: 'Unique Title', authors: ['A'], categories: ['fantasy'], price: { amountMinor: 1000, currency: 'IRR' } })
        .expect(201);
      expect(res.headers.location).toBe(`/books/${res.body.id}`);
      expect(res.body).toMatchObject({ slug: 'unique-title', language: 'en', stock: { available: 0, reserved: 0 }, inStock: false, description: null });
      expect(res.body.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7/);

      const again = await createBook({ title: 'Unique Title' });
      expect(again.slug).toMatch(/^unique-title-[0-9a-f]{6}$/);
    });

    it('rejects a duplicate ISBN (409), unknown category (422) and invalid fields (422)', async () => {
      const book = await createBook();
      const dup = await request(http).post('/books').set(admin).send({ isbn: book.isbn, title: 'X', authors: ['A'], categories: ['fantasy'], price: { amountMinor: 1, currency: 'IRR' } });
      expect(dup.status).toBe(409);
      expect(dup.headers['content-type']).toContain('application/problem+json');
      expect(dup.body.type).toMatch(/isbn-taken$/);

      const cat = await request(http).post('/books').set(admin).send({ isbn: nextIsbn(), title: 'X', authors: ['A'], categories: ['fantasy', 'poetry'], price: { amountMinor: 1, currency: 'IRR' } });
      expect(cat.status).toBe(422);
      expect(cat.body).toMatchObject({ type: expect.stringMatching(/unknown-category$/), errors: [{ field: 'categories.1', code: 'invalid_value' }] });

      const bad = await request(http).post('/books').set(admin).send({ isbn: '123', title: 'X' });
      expect(bad.status).toBe(422);
      expect(bad.body.type).toMatch(/validation-error$/);
    });

    it('needs an admin token for writes (401 / 403)', async () => {
      await request(http).post('/books').send({}).expect(401);
      const customer = { Authorization: `Bearer ${await env.token('customer')}` };
      const res = await request(http).post('/books').set(customer).send({});
      expect(res.status).toBe(403);
      expect(res.body.type).toMatch(/forbidden$/);
    });

    it('updates only the sent fields, keeps the slug and checks ISBN uniqueness', async () => {
      const a = await createBook({ title: 'Old Title' });
      const b = await createBook();
      const res = await request(http)
        .patch(`/books/${a.id}`)
        .set(admin)
        .send({ title: 'New Title', price: { amountMinor: 3900000, currency: 'IRR' }, description: null })
        .expect(200);
      expect(res.body).toMatchObject({ title: 'New Title', slug: 'old-title', price: { amountMinor: 3900000 }, description: null, authors: ['Frank Herbert'] });

      expect((await request(http).patch(`/books/${a.id}`).set(admin).send({ isbn: b.isbn })).body.type).toMatch(/isbn-taken$/);
      expect((await request(http).patch(`/books/${a.id}`).set(admin).send({ categories: ['nope'] })).status).toBe(422);
      expect((await request(http).patch(`/books/${a.id}`).set(admin).send({})).body.errors).toEqual([expect.objectContaining({ field: 'body', code: 'required' })]);
      await request(http).patch('/books/0193f8a2-6c1e-7d3a-9b2f-000000000000').set(admin).send({ title: 'x' }).expect(404);
    });

    it('soft-deletes: the book disappears but the document stays', async () => {
      const book = await createBook({ title: 'Doomed Book' });
      await request(http).get(`/books/${book.id}`).expect(200);
      await request(http).delete(`/books/${book.id}`).set(admin).expect(204);
      await request(http).get(`/books/${book.id}`).expect(404);
      await request(http).delete(`/books/${book.id}`).set(admin).expect(404);
      const list = await request(http).get('/books').query({ q: 'doomed' }).expect(200);
      expect(list.body.total).toBe(0);
      expect(await env.mongo.books.findById(book.id).lean()).toMatchObject({ deletedAt: expect.any(Date) });
    });

    it('answers a malformed ID with 422 and an unknown one with 404', async () => {
      const bad = await request(http).get('/books/not-a-uuid').expect(422);
      expect(bad.body.errors).toEqual([expect.objectContaining({ field: 'bookId', code: 'invalid_format' })]);
      const missing = await request(http).get('/books/0193f8a2-6c1e-7d3a-9b2f-000000000000').expect(404);
      expect(missing.body.type).toMatch(/not-found$/);
    });
  });

  describe('stock adjustment', () => {
    it('adds and removes copies; 409 insufficient-stock when it would go negative', async () => {
      const book = await createBook({ initialStock: 3 });
      expect((await request(http).patch(`/books/${book.id}/stock`).set(admin).send({ delta: 5, reason: 'delivery' }).expect(200)).body.stock).toEqual({ available: 8, reserved: 0 });
      const res = await request(http).patch(`/books/${book.id}/stock`).set(admin).send({ delta: -9 });
      expect(res.status).toBe(409);
      expect(res.body).toMatchObject({ type: expect.stringMatching(/insufficient-stock$/), detail: 'Cannot remove 9 copies; only 8 are available.' });
      await request(http).patch(`/books/${book.id}/stock`).set(admin).send({ delta: 0 }).expect(422);
    });

    it('never goes below zero when 30 admins remove a copy at the same time', async () => {
      const book = await createBook({ initialStock: 10 });
      const results = await Promise.all(
        Array.from({ length: 30 }, () => request(http).patch(`/books/${book.id}/stock`).set(admin).send({ delta: -1 })),
      );
      expect(results.filter((r) => r.status === 200)).toHaveLength(10);
      expect(results.filter((r) => r.status === 409)).toHaveLength(20);
      expect((await env.mongo.books.findById(book.id).lean())!.stock).toEqual({ available: 0, reserved: 0 });
    });
  });

  describe('search, filter, sort, paginate', () => {
    const ids: Record<string, string> = {};
    beforeAll(async () => {
      for (const [key, body] of Object.entries({
        hobbit: { title: 'The Hobbit', authors: ['J.R.R. Tolkien'], description: 'A hobbit goes on an adventure with dwarves.', categories: ['fantasy'], price: { amountMinor: 2000000, currency: 'IRR' }, initialStock: 0 },
        rings: { title: 'The Fellowship of the Ring', authors: ['J.R.R. Tolkien'], description: 'The ring must be destroyed.', categories: ['fantasy'], price: { amountMinor: 6000000, currency: 'IRR' }, initialStock: 4 },
        found: { title: 'Foundation', authors: ['Isaac Asimov'], description: 'Psychohistory predicts the fall of an empire; a hobbit is not involved.', categories: ['science-fiction'], price: { amountMinor: 3000000, currency: 'IRR' }, initialStock: 2 },
      })) {
        ids[key] = (await createBook({ ...body, language: 'en' })).id;
      }
    });

    const titles = (body: { items: { title: string }[] }) => body.items.map((b) => b.title);

    it('ranks full-text matches by relevance (title weighs most)', async () => {
      const res = await request(http).get('/books').query({ q: 'hobbit' }).expect(200);
      expect(titles(res.body)).toEqual(['The Hobbit', 'Foundation']);
      expect(res.body).toMatchObject({ page: 1, limit: 20, total: 2 });
    });

    it('filters by category, author, price range and stock', async () => {
      const q = (query: Record<string, string>) => request(http).get('/books').query(query).expect(200).then((r) => r.body);
      expect(titles(await q({ author: 'J.R.R. Tolkien', sort: 'title_asc' }))).toEqual(['The Fellowship of the Ring', 'The Hobbit']);
      expect(titles(await q({ author: 'J.R.R. Tolkien', inStock: 'true' }))).toEqual(['The Fellowship of the Ring']);
      expect(titles(await q({ category: 'fantasy', minPrice: '1000000', maxPrice: '2500000' }))).toEqual(['The Hobbit']);
      expect((await q({ category: 'fantasy', author: 'Isaac Asimov' })).total).toBe(0);
    });

    it('sorts and pages with stable totals', async () => {
      const page1 = await request(http).get('/books').query({ author: 'J.R.R. Tolkien', sort: 'price_desc', limit: '1' }).expect(200);
      const page2 = await request(http).get('/books').query({ author: 'J.R.R. Tolkien', sort: 'price_desc', limit: '1', page: '2' }).expect(200);
      expect([...titles(page1.body), ...titles(page2.body)]).toEqual(['The Fellowship of the Ring', 'The Hobbit']);
      expect(page2.body).toMatchObject({ page: 2, limit: 1, total: 2 });
    });

    it('sorts by copies sold and by copies left', async () => {
      await env.mongo.books.updateOne({ _id: ids.rings }, { $set: { soldCount: 7 } });
      await env.mongo.books.updateOne({ _id: ids.found }, { $set: { soldCount: 3 } });
      await env.mongo.books.updateOne({ _id: ids.hobbit }, { $unset: { soldCount: 1 } }); // an old book
      const get = async (sort: string) =>
        (await request(http).get('/books').query({ sort, limit: '100' }).expect(200)).body.items.filter((b: { id: string }) =>
          Object.values(ids).includes(b.id),
        ) as { title: string; soldCount: number }[];

      const best = await get('bestselling');
      expect(best.map((b) => [b.title, b.soldCount])).toEqual([['The Fellowship of the Ring', 7], ['Foundation', 3], ['The Hobbit', 0]]);
      expect((await get('stock_asc')).map((b) => b.title)).toEqual(['The Hobbit', 'Foundation', 'The Fellowship of the Ring']);
    });

    it('rejects bad query parameters with 422', async () => {
      const res = await request(http).get('/books').query({ limit: '101', sort: 'popular' }).expect(422);
      expect(res.body.errors.map((e: { field: string }) => e.field)).toEqual(['sort', 'limit']);
      const range = await request(http).get('/books').query({ minPrice: '10', maxPrice: '5' }).expect(422);
      expect(range.body.errors).toEqual([expect.objectContaining({ field: 'maxPrice', code: 'too_small' })]);
    });

    it('lists categories in display order with live book counts', async () => {
      const res = await request(http).get('/categories').expect(200);
      expect(res.body.items.map((c: { slug: string }) => c.slug)).toEqual(CATEGORIES.map((c) => c.slug));
      expect(res.body.items[0]).toEqual({ slug: 'fantasy', name: 'فانتزی', bookCount: expect.any(Number) });
    });
  });

  describe('seed command', () => {
    it('inserts new books, then on a second run updates details but never resets stock', async () => {
      const seed = new SeedService(env.mongo, env.app.get(CacheService));
      const book = {
        isbn: nextIsbn(),
        openLibraryId: 'OL1W',
        title: 'Seeded Book',
        authors: ['Seed Author'],
        description: null,
        categories: ['fantasy'],
        publisher: 'P',
        publishedYear: 1999,
        language: 'en',
        pages: 100,
        price: { amountMinor: 1500000, currency: 'IRR' },
        stock: 7,
        coverUrl: null,
      };
      expect(await seed.seed(CATEGORIES, [book])).toEqual({ categories: 2, inserted: 1, updated: 0 });
      const doc = (await env.mongo.books.findOne({ isbn: book.isbn }).lean())!;
      expect(doc.soldCount).toBe(0);
      await env.mongo.books.updateOne({ _id: doc._id }, { $inc: { 'stock.available': -2, soldCount: 2 } });

      expect(await seed.seed(CATEGORIES, [{ ...book, price: { amountMinor: 1600000, currency: 'IRR' } }])).toEqual({ categories: 2, inserted: 0, updated: 1 });
      const after = (await env.mongo.books.findOne({ isbn: book.isbn }).lean())!;
      expect(after).toMatchObject({ _id: doc._id, slug: 'seeded-book', price: { amountMinor: 1600000 }, stock: { available: 5, reserved: 0 }, soldCount: 2 });

      await expect(seed.seed(CATEGORIES, [{ ...book, isbn: nextIsbn(), categories: ['poetry'] }])).rejects.toThrow(/unknown categories poetry/);
    });
  });

  describe('cache', () => {
    it('serves GET /books/:id from Redis and invalidates it on writes', async () => {
      const book = await createBook({ title: 'Cached Book' });
      const hits = () => counter('cache_requests_total', { cache: 'book', result: 'hit' });
      const before = await hits();
      await request(http).get(`/books/${book.id}`).expect(200); // miss, fills the cache
      await request(http).get(`/books/${book.id}`).expect(200); // hit
      expect(await hits()).toBe(before + 1);

      await request(http).patch(`/books/${book.id}/stock`).set(admin).send({ delta: 3 }).expect(200);
      expect((await request(http).get(`/books/${book.id}`).expect(200)).body.stock.available).toBe(8);
      await request(http).patch(`/books/${book.id}`).set(admin).send({ title: 'Renamed Book' }).expect(200);
      expect((await request(http).get(`/books/${book.id}`).expect(200)).body.title).toBe('Renamed Book');
    });

    it('caches the first search pages and makes them stale after a catalog write', async () => {
      const q = { q: 'zanzibar' };
      expect((await request(http).get('/books').query(q).expect(200)).body.total).toBe(0);
      const listHits = () => counter('cache_requests_total', { cache: 'book_list', result: 'hit' });
      const before = await listHits();
      await request(http).get('/books').query(q).expect(200);
      expect(await listHits()).toBe(before + 1);

      await createBook({ title: 'Zanzibar Tales' }); // bumps the catalog generation
      expect((await request(http).get('/books').query(q).expect(200)).body.total).toBe(1);
    });

    it('reads the database once when many requests miss the same page together', async () => {
      const find = jest.spyOn(env.mongo.books, 'find');
      const answers = await Promise.all(Array.from({ length: 20 }, () => request(http).get('/books').query({ q: 'stampede' }).expect(200)));
      expect(answers.every((a) => a.body.total === 0)).toBe(true);
      const reads = find.mock.calls.length;
      find.mockRestore();
      expect(reads).toBeLessThan(5); // 20 without sharing; a late request may start a second read
    });

    it('does not cache or share a read that a write has overtaken', async () => {
      const cache = env.app.get(CacheService);
      let finish!: (value: string) => void;
      const old = cache.load('book:race', 60, () => new Promise<string>((resolve) => (finish = resolve)));
      await cache.del('book:race'); // the write
      expect(await cache.load('book:race', 60, async () => 'new')).toBe('new');
      finish('old');
      expect(await old).toBe('old');
      expect(await cache.get('book', 'book:race')).toBe('new');
    });

    it('keeps working without Redis: reads go to MongoDB, readiness stays OK (runs last)', async () => {
      const book = await createBook({ title: 'Redis Down Book' });
      await env.redisContainer.stop();

      for (let i = 0; i < 6; i++) await request(http).get(`/books/${book.id}`).expect(200);
      expect((await request(http).get('/books').query({ q: 'redis' }).expect(200)).body.total).toBe(1);
      await request(http).patch(`/books/${book.id}/stock`).set(admin).send({ delta: 1 }).expect(200);

      const ready = await request(http).get('/health/ready').expect(200);
      expect(ready.body).toEqual({ status: 'ok', checks: { mongo: 'up', redis: 'down' } });
      expect(await counter('cache_requests_total', { cache: 'book', result: 'error' })).toBeGreaterThanOrEqual(5);
      expect(await counter('circuit_breaker_state', { target: 'redis' })).toBe(1);
    });
  });

  it('exposes health and Prometheus metrics', async () => {
    await request(http).get('/health/live').expect(200, { status: 'ok' });
    const metrics = await request(http).get('/metrics').expect(200);
    expect(metrics.text).toContain('http_requests_total{method="GET",route="/books/:bookId"');
    expect(metrics.text).toContain('cache_requests_total');
  });
});
