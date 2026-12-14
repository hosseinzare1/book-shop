/**
 * Fetches the demo catalog ONCE from Open Library (https://openlibrary.org, open data)
 * and writes scripts/seed/books.json, which is committed. `make seed` loads that file;
 * nothing calls Open Library at runtime.
 *
 *   node scripts/seed/fetch-openlibrary.ts            # ~10 min, about 600 requests
 *   node scripts/seed/fetch-openlibrary.ts --per 5    # quick trial run
 *
 * Plain Node 26 (built-in TypeScript type stripping), no dependencies.
 * Polite by design: one request at a time, a pause between requests, a descriptive
 * User-Agent without personal data, and a retry with back-off on 429/5xx.
 *
 * Prices and stock are NOT from Open Library: they are generated deterministically from
 * the ISBN (same ISBN -> same price on every run), in whole Iranian rials.
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, 'books.json');
const BASE = 'https://openlibrary.org';
const USER_AGENT = 'BookShopCourseworkSeed/1.0 (university project; one-time catalog fetch)';
const PAUSE_MS = 600;
const SEARCH_LIMIT = 80;

const perArg = process.argv.indexOf('--per');
const PER_CATEGORY = perArg > 0 ? Number(process.argv[perArg + 1]) : 30;

interface Category {
  slug: string;
  name: string;
  sortOrder: number;
  /** Open Library subject used for the search. */
  subject: string;
  /** Lower-case words that, found in a work's subjects, also put the book in this category. */
  match: string[];
}

interface SearchDoc {
  key: string;
  title: string;
  author_name?: string[];
  isbn?: string[];
  first_publish_year?: number;
  cover_i?: number;
  number_of_pages_median?: number;
  language?: string[];
  subject?: string[];
}

interface SeedBook {
  isbn: string;
  openLibraryId: string;
  title: string;
  authors: string[];
  description: string | null;
  categories: string[];
  publisher: string | null;
  publishedYear: number | null;
  language: string;
  pages: number | null;
  price: { amountMinor: number; currency: 'IRR' };
  stock: number;
  coverUrl: string;
}

const categories = JSON.parse(readFileSync(join(HERE, 'categories.json'), 'utf8')) as Category[];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function getJson<T>(path: string): Promise<T | null> {
  for (let attempt = 1; attempt <= 4; attempt++) {
    await sleep(PAUSE_MS);
    const res = await fetch(BASE + path, { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' } });
    if (res.ok) return (await res.json()) as T;
    if (res.status === 404) return null;
    if (res.status === 429 || res.status >= 500) {
      const wait = 2000 * 2 ** attempt;
      console.warn(`  ${res.status} on ${path}, retrying in ${wait / 1000} s`);
      await sleep(wait);
      continue;
    }
    throw new Error(`${res.status} ${res.statusText} for ${path}`);
  }
  throw new Error(`giving up on ${path}`);
}

/** Prefer an English-language ISBN-13 (978-0/978-1), then any ISBN-13, then a converted ISBN-10. */
export function pickIsbn13(isbns: string[] = []): string | null {
  const clean = isbns.map((i) => i.replace(/[^0-9X]/gi, '').toUpperCase());
  const thirteen = clean.filter((i) => /^97[89]\d{10}$/.test(i));
  const english = thirteen.find((i) => i.startsWith('9780') || i.startsWith('9781'));
  if (english) return english;
  const tenEnglish = clean.find((i) => /^[01]\d{8}[\dX]$/.test(i));
  if (tenEnglish) return isbn10to13(tenEnglish);
  return thirteen[0] ?? null;
}

export function isbn10to13(isbn10: string): string {
  const core = '978' + isbn10.slice(0, 9);
  const sum = [...core].reduce((s, d, i) => s + Number(d) * (i % 2 === 0 ? 1 : 3), 0);
  return core + ((10 - (sum % 10)) % 10);
}

const LANGUAGES: Record<string, string> = { eng: 'en', fre: 'fr', ger: 'de', spa: 'es', ita: 'it', per: 'fa', rus: 'ru', jpn: 'ja' };

/** Deterministic number in [0, n) from a string. */
function hashInt(s: string, salt: string, n: number): number {
  return createHash('sha256').update(salt + s).digest().readUInt32BE(0) % n;
}

/** 1,500,000-12,000,000 rials (150,000-1,200,000 Toman), rounded to 10,000 rials. */
function priceFor(isbn: string): number {
  return (150 + hashInt(isbn, 'price', 1051)) * 10_000;
}

/** 0-40 copies; about 1 book in 12 is out of stock (shows the inStock filter in the demo). */
function stockFor(isbn: string): number {
  return hashInt(isbn, 'oos', 12) === 0 ? 0 : 1 + hashInt(isbn, 'stock', 40);
}

function textOf(v: unknown): string | null {
  const raw = typeof v === 'string' ? v : v && typeof v === 'object' && 'value' in v ? String((v as { value: unknown }).value) : null;
  if (!raw) return null;
  // Drop markdown links/rules and the "([source][1])" footers Open Library descriptions often have.
  const text = raw
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\[[^\]]*\]\[\d+\]/g, '')
    .replace(/^\s*\[\d+\]:.*$/gm, '')
    .replace(/-{3,}[\s\S]*$/m, '')
    .replace(/\r/g, '')
    .trim();
  if (!text) return null;
  return text.length > 1500 ? text.slice(0, 1497).replace(/\s+\S*$/, '') + '...' : text;
}

async function main(): Promise<void> {
  const books = new Map<string, SeedBook>(); // by ISBN
  const works = new Set<string>();

  for (const cat of categories) {
    console.log(`subject ${cat.subject} -> ${cat.slug}`);
    const fields = 'key,title,author_name,isbn,first_publish_year,cover_i,number_of_pages_median,language,subject';
    const res = await getJson<{ docs: SearchDoc[] }>(
      `/search.json?subject=${encodeURIComponent(cat.subject)}&fields=${fields}&sort=rating&limit=${SEARCH_LIMIT}`,
    );
    let taken = 0;
    for (const doc of res?.docs ?? []) {
      if (taken >= PER_CATEGORY) break;
      const isbn = pickIsbn13(doc.isbn);
      if (!isbn || !doc.cover_i || !doc.author_name?.length || works.has(doc.key) || books.has(isbn)) continue;
      if (doc.title.length > 300) continue;

      const workId = doc.key.replace('/works/', '');
      const work = await getJson<{ description?: unknown }>(`/works/${workId}.json`);
      const edition = await getJson<{ publishers?: string[]; number_of_pages?: number }>(`/isbn/${isbn}.json`);

      const subjects = (doc.subject ?? []).map((s) => s.toLowerCase());
      const extra = categories
        .filter((c) => c.slug !== cat.slug && c.match.some((m) => subjects.some((s) => s.includes(m))))
        .map((c) => c.slug);
      const languages = doc.language ?? [];
      const year = doc.first_publish_year;

      books.set(isbn, {
        isbn,
        openLibraryId: workId,
        title: doc.title,
        authors: doc.author_name.slice(0, 5),
        description: textOf(work?.description),
        categories: [cat.slug, ...extra].slice(0, 3),
        publisher: edition?.publishers?.[0]?.slice(0, 200) ?? null,
        publishedYear: year && year >= 1400 && year <= 2100 ? year : null,
        language: languages.includes('eng') || !languages.length ? 'en' : (LANGUAGES[languages[0]] ?? 'en'),
        pages: edition?.number_of_pages ?? doc.number_of_pages_median ?? null,
        price: { amountMinor: priceFor(isbn), currency: 'IRR' },
        stock: stockFor(isbn),
        coverUrl: `https://covers.openlibrary.org/b/id/${doc.cover_i}-L.jpg`,
      });
      works.add(doc.key);
      taken++;
    }
    console.log(`  ${taken} books`);
  }

  const list = [...books.values()].sort((a, b) => a.isbn.localeCompare(b.isbn));
  writeFileSync(OUT, JSON.stringify(list, null, 2) + '\n');
  console.log(`wrote ${list.length} books to ${OUT}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((e: Error) => {
    console.error(e.message);
    process.exit(1);
  });
}
