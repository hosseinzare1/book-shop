import { Schema } from 'mongoose';

/**
 * product_db collections (docs/database/mongodb.md#product_db).
 * Every document's `_id` is a string: a UUIDv7 for books, the slug for categories,
 * the order ID for reservations.
 */

export const CURRENCY = 'IRR';

export interface Money {
  amountMinor: number;
  currency: typeof CURRENCY;
}

export interface BookDoc {
  _id: string;
  isbn: string;
  openLibraryId: string | null;
  title: string;
  slug: string;
  authors: string[];
  description: string | null;
  categories: string[];
  publisher: string | null;
  publishedYear: number | null;
  language: string;
  pages: number | null;
  price: Money;
  stock: { available: number; reserved: number };
  /** Copies in committed orders. Missing in books stored before it was added (read it as 0). */
  soldCount?: number;
  coverUrl: string | null;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface CategoryDoc {
  _id: string;
  name: string;
  sortOrder: number;
}

export const RESERVATION_STATUSES = ['RESERVED', 'COMMITTED', 'RELEASED'] as const;
export type ReservationState = (typeof RESERVATION_STATUSES)[number];

export interface ReservationItem {
  bookId: string;
  quantity: number;
}

export interface ReservationDoc {
  _id: string;
  items: ReservationItem[];
  status: ReservationState;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

// Collections are created explicitly (with a JSON Schema validator) by MongoService, not by Mongoose.
const common = { versionKey: false, timestamps: true, autoCreate: false, autoIndex: false } as const;

export const BookSchema = new Schema<BookDoc>(
  {
    _id: { type: String, required: true },
    isbn: { type: String, required: true },
    openLibraryId: { type: String, default: null },
    title: { type: String, required: true },
    slug: { type: String, required: true },
    authors: { type: [String], required: true },
    description: { type: String, default: null },
    categories: { type: [String], required: true },
    publisher: { type: String, default: null },
    publishedYear: { type: Number, default: null },
    language: { type: String, required: true, default: 'en' },
    pages: { type: Number, default: null },
    price: {
      amountMinor: { type: Number, required: true, min: 1 },
      currency: { type: String, required: true, enum: [CURRENCY] },
    },
    stock: {
      available: { type: Number, required: true, min: 0, default: 0 },
      reserved: { type: Number, required: true, min: 0, default: 0 },
    },
    soldCount: { type: Number, min: 0, default: 0 },
    coverUrl: { type: String, default: null },
    deletedAt: { type: Date, default: null },
  },
  common,
);

BookSchema.index({ isbn: 1 }, { unique: true, name: 'isbn_unique' });
BookSchema.index({ slug: 1 }, { unique: true, name: 'slug_unique' });
BookSchema.index(
  { title: 'text', authors: 'text', description: 'text' },
  {
    name: 'books_text',
    weights: { title: 10, authors: 5, description: 1 },
    default_language: 'english',
    // Books have a `language` field ("en", "fa", ...). By default MongoDB reads a field with that
    // name as the stemming language of the document and rejects languages it does not know.
    language_override: 'textLanguage',
  },
);
BookSchema.index({ categories: 1, 'price.amountMinor': 1 }, { name: 'category_price' });
BookSchema.index({ authors: 1 }, { name: 'authors' });
BookSchema.index({ 'price.amountMinor': 1 }, { name: 'price' });
BookSchema.index({ createdAt: -1 }, { name: 'created_desc' });
BookSchema.index({ soldCount: -1, _id: -1 }, { name: 'bestselling' });

export const CategorySchema = new Schema<CategoryDoc>(
  {
    _id: { type: String, required: true },
    name: { type: String, required: true },
    sortOrder: { type: Number, required: true },
  },
  { versionKey: false, autoCreate: false, autoIndex: false },
);

export const ReservationSchema = new Schema<ReservationDoc>(
  {
    _id: { type: String, required: true },
    items: {
      type: [{ _id: false, bookId: { type: String, required: true }, quantity: { type: Number, required: true } }],
      required: true,
    },
    status: { type: String, required: true, enum: RESERVATION_STATUSES },
    expiresAt: { type: Date, required: true },
  },
  common,
);
ReservationSchema.index({ status: 1, expiresAt: 1 }, { name: 'status_expires' });

const number = { bsonType: ['int', 'long', 'double'] };

/**
 * Collection validators: a second line of defence behind the application rules
 * (docs/database/mongodb.md: price > 0, currency IRR, stock never negative).
 */
export const VALIDATORS: Record<string, object> = {
  books: {
    $jsonSchema: {
      bsonType: 'object',
      required: ['_id', 'isbn', 'title', 'slug', 'authors', 'categories', 'price', 'stock'],
      properties: {
        _id: { bsonType: 'string' },
        isbn: { bsonType: 'string', pattern: '^97[89][0-9]{10}$' },
        price: {
          bsonType: 'object',
          required: ['amountMinor', 'currency'],
          properties: { amountMinor: { ...number, minimum: 1 }, currency: { enum: [CURRENCY] } },
        },
        soldCount: { ...number, minimum: 0 },
        stock: {
          bsonType: 'object',
          required: ['available', 'reserved'],
          properties: { available: { ...number, minimum: 0 }, reserved: { ...number, minimum: 0 } },
        },
      },
    },
  },
  categories: {
    $jsonSchema: {
      bsonType: 'object',
      required: ['_id', 'name', 'sortOrder'],
      properties: { _id: { bsonType: 'string' }, name: { bsonType: 'string' } },
    },
  },
  reservations: {
    $jsonSchema: {
      bsonType: 'object',
      required: ['_id', 'items', 'status', 'expiresAt'],
      properties: { status: { enum: [...RESERVATION_STATUSES] }, expiresAt: { bsonType: 'date' } },
    },
  },
};
