import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  Equals,
  IsArray,
  IsBoolean,
  IsDefined,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  NotEquals,
  ValidateNested,
} from 'class-validator';
import { ISBN13, IsNullable, IsOptionalNotNull, LANGUAGE, SLUG } from '../../common/problem/validators';
import { BookDoc, CURRENCY } from '../../mongo/schemas';

export const MAX_PRICE = 10_000_000_000;
export const SORTS = ['relevance', 'newest', 'title_asc', 'title_desc', 'price_asc', 'price_desc', 'bestselling', 'stock_asc'] as const;
export type BookSort = (typeof SORTS)[number];

// ----------------------------------------------------------------------------- responses

export class MoneyDto {
  @ApiProperty({ type: 'integer', format: 'int64', minimum: 0, example: 4500000, description: 'Whole Iranian rials.' })
  amountMinor: number;
  @ApiProperty({ enum: [CURRENCY] })
  currency: typeof CURRENCY;
}

export class StockDto {
  @ApiProperty({ minimum: 0, description: 'Copies that can be ordered now.' }) available: number;
  @ApiProperty({ minimum: 0, description: 'Copies held for orders that are being paid.' }) reserved: number;
}

export class BookDto {
  @ApiProperty({ format: 'uuid', example: '0193f8a2-6c1e-7d3a-9b2f-4e5d6c7b8a90' }) id: string;
  @ApiProperty({ pattern: ISBN13.source, example: '9780441172719' }) isbn: string;
  @ApiProperty({ example: 'Dune' }) title: string;
  @ApiProperty({ example: 'dune' }) slug: string;
  @ApiProperty({ type: [String], example: ['Frank Herbert'] }) authors: string[];
  @ApiProperty({ type: String, nullable: true }) description: string | null;
  @ApiProperty({ type: [String], example: ['science-fiction'] }) categories: string[];
  @ApiProperty({ type: String, nullable: true }) publisher: string | null;
  @ApiProperty({ type: 'integer', nullable: true, example: 1965 }) publishedYear: number | null;
  @ApiProperty({ description: 'ISO 639-1 code.', example: 'en' }) language: string;
  @ApiProperty({ type: 'integer', nullable: true, example: 896 }) pages: number | null;
  @ApiProperty({ type: MoneyDto }) price: MoneyDto;
  @ApiProperty({ type: StockDto }) stock: StockDto;
  @ApiProperty({ type: 'integer', minimum: 0, example: 12, description: 'Copies sold in paid orders; cancelled orders are taken off.' })
  soldCount: number;
  @ApiProperty({ description: 'Shortcut for `stock.available > 0`.' }) inStock: boolean;
  @ApiProperty({ type: String, format: 'uri', nullable: true }) coverUrl: string | null;
  @ApiProperty({ type: String, nullable: true, description: 'Open Library work ID, for attribution.', example: 'OL893415W' })
  openLibraryId: string | null;
  @ApiProperty({ format: 'date-time' }) createdAt: string;
  @ApiProperty({ format: 'date-time' }) updatedAt: string;
}

export class BookPageDto {
  @ApiProperty({ type: [BookDto] }) items: BookDto[];
  @ApiProperty({ minimum: 1 }) page: number;
  @ApiProperty({ minimum: 1 }) limit: number;
  @ApiProperty({ minimum: 0 }) total: number;
}

/** Document -> API shape. */
export function toBookDto(b: BookDoc): BookDto {
  return {
    id: b._id,
    isbn: b.isbn,
    title: b.title,
    slug: b.slug,
    authors: b.authors,
    description: b.description ?? null,
    categories: b.categories,
    publisher: b.publisher ?? null,
    publishedYear: b.publishedYear ?? null,
    language: b.language,
    pages: b.pages ?? null,
    price: { amountMinor: b.price.amountMinor, currency: b.price.currency },
    stock: { available: b.stock.available, reserved: b.stock.reserved },
    soldCount: b.soldCount ?? 0,
    inStock: b.stock.available > 0,
    coverUrl: b.coverUrl ?? null,
    openLibraryId: b.openLibraryId ?? null,
    createdAt: new Date(b.createdAt).toISOString(),
    updatedAt: new Date(b.updatedAt).toISOString(),
  };
}

// ------------------------------------------------------------------------------ requests

/** Query strings "true"/"false" -> booleans (anything else stays a string and fails @IsBoolean). */
const toBoolean = ({ value }: { value: unknown }) => (value === 'true' ? true : value === 'false' ? false : value);

export class ListBooksQuery {
  @ApiPropertyOptional({ minLength: 1, maxLength: 100, description: 'Full-text search over title, authors and description.', example: 'harry potter' })
  @IsOptional() @IsString() @MinLength(1) @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({ pattern: SLUG.source, description: 'Category slug.', example: 'fantasy' })
  @IsOptional() @IsString() @Matches(SLUG, { message: 'must be a category slug (lower-case, kebab-case)' })
  category?: string;

  @ApiPropertyOptional({ maxLength: 100, description: 'Exact author name.' })
  @IsOptional() @IsString() @MaxLength(100)
  author?: string;

  @ApiPropertyOptional({ type: 'integer', format: 'int64', minimum: 0, description: 'Minimum price in rials (inclusive).' })
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(MAX_PRICE)
  minPrice?: number;

  @ApiPropertyOptional({ type: 'integer', format: 'int64', minimum: 0, description: 'Maximum price in rials (inclusive).' })
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(MAX_PRICE)
  maxPrice?: number;

  @ApiPropertyOptional({ description: 'Only books with `stock.available > 0`.' })
  @IsOptional() @Transform(toBoolean) @IsBoolean()
  inStock?: boolean;

  @ApiPropertyOptional({ enum: SORTS, description:
    '`relevance` needs `q`; without `q` the default is `newest`. `bestselling`: most sold first. `stock_asc`: fewest available copies first.' })
  @IsOptional() @IsIn(SORTS)
  sort?: BookSort;

  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  page: number = 1;

  @ApiPropertyOptional({ minimum: 1, maximum: 100, default: 20 })
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100)
  limit: number = 20;
}

export class PriceRequest {
  @ApiProperty({ type: 'integer', format: 'int64', minimum: 1, maximum: MAX_PRICE, example: 4500000 })
  @IsInt() @Min(1) @Max(MAX_PRICE)
  amountMinor: number;

  @ApiProperty({ enum: [CURRENCY] })
  @IsString() @Equals(CURRENCY, { message: 'must be IRR' })
  currency: typeof CURRENCY;
}

export class CreateBookRequest {
  @ApiProperty({ pattern: ISBN13.source, example: '9780441172719' })
  @IsString() @Matches(ISBN13, { message: 'must be an ISBN-13 without dashes' })
  isbn: string;

  @ApiProperty({ minLength: 1, maxLength: 300, example: 'Dune' })
  @IsString() @MinLength(1) @MaxLength(300)
  title: string;

  @ApiProperty({ type: [String], minItems: 1, maxItems: 10, example: ['Frank Herbert'] })
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(10) @IsString({ each: true }) @MinLength(1, { each: true }) @MaxLength(100, { each: true })
  authors: string[];

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 5000 })
  @IsNullable() @IsString() @MaxLength(5000)
  description?: string | null;

  @ApiProperty({ type: [String], minItems: 1, maxItems: 5, uniqueItems: true, example: ['science-fiction'] })
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(5) @ArrayUnique() @IsString({ each: true })
  @Matches(SLUG, { each: true, message: 'each category must be a slug' })
  categories: string[];

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 200 })
  @IsNullable() @IsString() @MaxLength(200)
  publisher?: string | null;

  @ApiPropertyOptional({ type: 'integer', nullable: true, minimum: 1400, maximum: 2100, example: 1965 })
  @IsNullable() @IsInt() @Min(1400) @Max(2100)
  publishedYear?: number | null;

  @ApiPropertyOptional({ pattern: LANGUAGE.source, default: 'en' })
  @IsOptionalNotNull() @IsString() @Matches(LANGUAGE, { message: 'must be an ISO 639-1 code' })
  language?: string;

  @ApiPropertyOptional({ type: 'integer', nullable: true, minimum: 1, maximum: 20000 })
  @IsNullable() @IsInt() @Min(1) @Max(20000)
  pages?: number | null;

  @ApiProperty({ type: PriceRequest })
  @IsDefined() @ValidateNested() @Type(() => PriceRequest)
  price: PriceRequest;

  @ApiPropertyOptional({ type: String, format: 'uri', nullable: true, maxLength: 500 })
  @IsNullable() @IsString() @IsUrl({ protocols: ['http', 'https'], require_protocol: true }) @MaxLength(500)
  coverUrl?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 30 })
  @IsNullable() @IsString() @MaxLength(30)
  openLibraryId?: string | null;

  @ApiPropertyOptional({ minimum: 0, maximum: 100000, default: 0 })
  @IsOptionalNotNull() @IsInt() @Min(0) @Max(100000)
  initialStock?: number;
}

/** Any subset of the create fields except `initialStock` (at least one). */
export class UpdateBookRequest {
  @ApiPropertyOptional({ pattern: ISBN13.source })
  @IsOptionalNotNull() @IsString() @Matches(ISBN13, { message: 'must be an ISBN-13 without dashes' })
  isbn?: string;

  @ApiPropertyOptional({ minLength: 1, maxLength: 300 })
  @IsOptionalNotNull() @IsString() @MinLength(1) @MaxLength(300)
  title?: string;

  @ApiPropertyOptional({ type: [String], minItems: 1, maxItems: 10 })
  @IsOptionalNotNull() @IsArray() @ArrayMinSize(1) @ArrayMaxSize(10) @IsString({ each: true })
  @MinLength(1, { each: true }) @MaxLength(100, { each: true })
  authors?: string[];

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 5000 })
  @IsNullable() @IsString() @MaxLength(5000)
  description?: string | null;

  @ApiPropertyOptional({ type: [String], minItems: 1, maxItems: 5, uniqueItems: true })
  @IsOptionalNotNull() @IsArray() @ArrayMinSize(1) @ArrayMaxSize(5) @ArrayUnique() @IsString({ each: true })
  @Matches(SLUG, { each: true, message: 'each category must be a slug' })
  categories?: string[];

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 200 })
  @IsNullable() @IsString() @MaxLength(200)
  publisher?: string | null;

  @ApiPropertyOptional({ type: 'integer', nullable: true, minimum: 1400, maximum: 2100 })
  @IsNullable() @IsInt() @Min(1400) @Max(2100)
  publishedYear?: number | null;

  @ApiPropertyOptional({ pattern: LANGUAGE.source })
  @IsOptionalNotNull() @IsString() @Matches(LANGUAGE, { message: 'must be an ISO 639-1 code' })
  language?: string;

  @ApiPropertyOptional({ type: 'integer', nullable: true, minimum: 1, maximum: 20000 })
  @IsNullable() @IsInt() @Min(1) @Max(20000)
  pages?: number | null;

  @ApiPropertyOptional({ type: PriceRequest })
  @IsOptionalNotNull() @ValidateNested() @Type(() => PriceRequest)
  price?: PriceRequest;

  @ApiPropertyOptional({ type: String, format: 'uri', nullable: true, maxLength: 500 })
  @IsNullable() @IsString() @IsUrl({ protocols: ['http', 'https'], require_protocol: true }) @MaxLength(500)
  coverUrl?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 30 })
  @IsNullable() @IsString() @MaxLength(30)
  openLibraryId?: string | null;
}

export class StockAdjustmentRequest {
  @ApiProperty({ type: 'integer', minimum: -100000, maximum: 100000, description: 'Copies to add (positive) or remove (negative). Not zero.', example: 5 })
  @IsInt() @Min(-100000) @Max(100000) @NotEquals(0, { message: 'must not be 0' })
  delta: number;

  @ApiPropertyOptional({ maxLength: 200, example: 'New delivery from the publisher' })
  @IsOptional() @IsString() @MaxLength(200)
  reason?: string;
}
