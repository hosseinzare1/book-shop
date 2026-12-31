import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { toFieldErrors } from '../../common/problem/validation';
import { BookDoc } from '../../mongo/schemas';
import { CreateBookRequest, ListBooksQuery, StockAdjustmentRequest, UpdateBookRequest, toBookDto } from './book.dto';

async function errorsFor<T extends object>(cls: new () => T, body: object) {
  return toFieldErrors(await validate(plainToInstance(cls, body), { whitelist: true, forbidUnknownValues: true }));
}

const valid = {
  isbn: '9780441172719',
  title: 'Dune',
  authors: ['Frank Herbert'],
  categories: ['science-fiction'],
  price: { amountMinor: 4500000, currency: 'IRR' },
};

describe('book DTO validation -> stable field codes', () => {
  it('accepts a minimal valid book', async () => {
    expect(await errorsFor(CreateBookRequest, valid)).toEqual([]);
  });

  it('reports every invalid create field', async () => {
    const errors = await errorsFor(CreateBookRequest, {
      isbn: '0441172717',
      title: '',
      authors: [],
      categories: ['Sci Fi', 'Sci Fi'],
      price: { amountMinor: 0, currency: 'USD' },
      coverUrl: 'ftp://x',
      initialStock: -1,
    });
    expect(errors.map((e) => [e.field, e.code])).toEqual([
      ['isbn', 'invalid_format'],
      ['title', 'too_short'],
      ['authors', 'too_short'],
      ['categories', 'invalid_format'],
      ['price.amountMinor', 'too_small'],
      ['price.currency', 'invalid_value'],
      ['coverUrl', 'invalid_format'],
      ['initialStock', 'too_small'],
    ]);
  });

  it('flags a missing price and duplicate categories', async () => {
    const errors = await errorsFor(CreateBookRequest, { ...valid, price: undefined, categories: ['fantasy', 'fantasy'] });
    expect(errors.map((e) => [e.field, e.code])).toEqual([
      ['categories', 'not_unique'],
      ['price', 'required'],
    ]);
  });

  it('patch: only sent fields are validated; nullable fields accept null', async () => {
    expect(await errorsFor(UpdateBookRequest, { description: null, pages: null })).toEqual([]);
    expect((await errorsFor(UpdateBookRequest, { title: null })).map((e) => e.code)).toEqual(['required']);
  });

  it('stock delta must be a non-zero integer within limits', async () => {
    expect(await errorsFor(StockAdjustmentRequest, { delta: 5 })).toEqual([]);
    expect((await errorsFor(StockAdjustmentRequest, { delta: 0 })).map((e) => e.code)).toEqual(['invalid_value']);
    expect((await errorsFor(StockAdjustmentRequest, { delta: 1.5 })).map((e) => e.code)).toEqual(['invalid_type']);
    expect((await errorsFor(StockAdjustmentRequest, { delta: 200000 })).map((e) => e.code)).toEqual(['too_large']);
  });

  it('converts query strings and checks limits', async () => {
    const q = plainToInstance(ListBooksQuery, { minPrice: '100', inStock: 'true', page: '2' });
    expect(q).toMatchObject({ minPrice: 100, inStock: true, page: 2, limit: 20 });
    const errors = await errorsFor(ListBooksQuery, { inStock: 'yes', sort: 'popular', limit: '101', category: 'Bad Slug' });
    expect(errors.map((e) => [e.field, e.code])).toEqual([
      ['category', 'invalid_format'],
      ['inStock', 'invalid_type'],
      ['sort', 'invalid_value'],
      ['limit', 'too_large'],
    ]);
  });
});

describe('toBookDto', () => {
  it('maps the document and derives inStock', () => {
    const doc = {
      _id: 'id-1',
      ...valid,
      slug: 'dune',
      openLibraryId: null,
      description: null,
      publisher: null,
      publishedYear: null,
      language: 'en',
      pages: null,
      price: { amountMinor: 1, currency: 'IRR' },
      stock: { available: 0, reserved: 2 },
      coverUrl: null,
      deletedAt: null,
      createdAt: new Date('2026-12-08T14:03:00.123Z'),
      updatedAt: new Date('2026-12-08T14:03:00.123Z'),
    } as BookDoc;
    expect(toBookDto(doc)).toMatchObject({ id: 'id-1', soldCount: 0, inStock: false, stock: { available: 0, reserved: 2 }, createdAt: '2026-12-08T14:03:00.123Z' });
  });
});
