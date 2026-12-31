import { buildBookQuery, effectiveSort, slugify } from './book-query';

describe('buildBookQuery', () => {
  it('always hides deleted books and defaults to newest first', () => {
    expect(buildBookQuery({})).toEqual({ filter: { deletedAt: null }, sort: { createdAt: -1, _id: -1 } });
  });

  it('combines text search, category, author, price range and inStock', () => {
    const q = buildBookQuery({ q: 'dune', category: 'science-fiction', author: 'Frank Herbert', minPrice: 100, maxPrice: 500, inStock: true });
    expect(q.filter).toEqual({
      deletedAt: null,
      $text: { $search: 'dune' },
      categories: 'science-fiction',
      authors: 'Frank Herbert',
      'price.amountMinor': { $gte: 100, $lte: 500 },
      'stock.available': { $gt: 0 },
    });
    expect(q.sort).toEqual({ score: { $meta: 'textScore' }, _id: 1 });
    expect(q.projection).toEqual({ score: { $meta: 'textScore' } });
  });

  it('supports a one-sided price range and inStock=false (no filter)', () => {
    expect(buildBookQuery({ minPrice: 0, inStock: false }).filter).toEqual({ deletedAt: null, 'price.amountMinor': { $gte: 0 } });
    expect(buildBookQuery({ maxPrice: 9 }).filter).toEqual({ deletedAt: null, 'price.amountMinor': { $lte: 9 } });
  });

  it.each([
    ['title_asc', { title: 1, _id: 1 }],
    ['title_desc', { title: -1, _id: -1 }],
    ['price_asc', { 'price.amountMinor': 1, _id: 1 }],
    ['price_desc', { 'price.amountMinor': -1, _id: -1 }],
    ['bestselling', { soldCount: -1, _id: -1 }],
    ['stock_asc', { 'stock.available': 1, _id: 1 }],
  ] as const)('sorts by %s', (sort, spec) => {
    expect(buildBookQuery({ sort }).sort).toEqual(spec);
  });
});

describe('effectiveSort', () => {
  it('uses relevance only with a search text', () => {
    expect(effectiveSort(undefined, true)).toBe('relevance');
    expect(effectiveSort(undefined, false)).toBe('newest');
    expect(effectiveSort('relevance', false)).toBe('newest');
    expect(effectiveSort('price_asc', true)).toBe('price_asc');
  });
});

describe('slugify', () => {
  it.each([
    ['Dune', 'dune'],
    ["The Hitchhiker's Guide to the Galaxy", 'the-hitchhiker-s-guide-to-the-galaxy'],
    ['Les Misérables', 'les-miserables'],
    ['  --Hello,   World!--  ', 'hello-world'],
    ['شازده کوچولو', 'book'],
  ])('%s -> %s', (title, slug) => {
    expect(slugify(title)).toBe(slug);
  });

  it('keeps slugs at most 80 characters without a trailing dash', () => {
    const s = slugify('a '.repeat(100));
    expect(s.length).toBeLessThanOrEqual(80);
    expect(s.endsWith('-')).toBe(false);
  });
});
