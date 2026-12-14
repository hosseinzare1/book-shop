import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query, Res } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { AuthUser, CurrentUser, Public, Roles } from '../common/auth/auth.decorators';
import { ApiProblems, UuidParam } from '../common/problem/problem.docs';
import { BooksService } from './books.service';
import {
  BookDto,
  BookPageDto,
  CreateBookRequest,
  ListBooksQuery,
  StockAdjustmentRequest,
  UpdateBookRequest,
} from './dto/book.dto';

@Controller('books')
export class BooksController {
  constructor(private readonly books: BooksService) {}

  @Public()
  @Get()
  @ApiTags('books')
  @ApiOperation({
    operationId: 'listBooks',
    summary: 'Search, filter, sort and page through books',
    description:
      'Public. Soft-deleted books never appear. `q` is a full-text search over title, authors and description. ' +
      '`sort=relevance` is only meaningful with `q`; without `q` the default is `newest`. ' +
      'The first pages are cached for a few seconds.',
  })
  @ApiOkResponse({ type: BookPageDto })
  @ApiProblems(422)
  list(@Query() query: ListBooksQuery): Promise<BookPageDto> {
    return this.books.list(query);
  }

  @Public()
  @Get(':bookId')
  @ApiTags('books')
  @ApiOperation({ operationId: 'getBook', summary: 'Get one book', description: 'Public. Served from the Redis cache when possible.' })
  @ApiOkResponse({ type: BookDto })
  @ApiProblems(404, 422)
  get(@Param('bookId', UuidParam('bookId')) id: string): Promise<BookDto> {
    return this.books.get(id);
  }

  @Post()
  @Roles('admin')
  @HttpCode(201)
  @ApiTags('admin')
  @ApiBearerAuth()
  @ApiOperation({
    operationId: 'createBook',
    summary: 'Add a book',
    description:
      'Stock starts at `initialStock` (default 0). The slug is generated from the title (made unique). ' +
      '409 `isbn-taken`; 422 `unknown-category` for a category slug that does not exist.',
  })
  @ApiCreatedResponse({ type: BookDto })
  @ApiProblems(400, 401, 403, 409, 422)
  async create(@Body() body: CreateBookRequest, @Res({ passthrough: true }) res: Response): Promise<BookDto> {
    const book = await this.books.create(body);
    res.location(`/books/${book.id}`);
    return book;
  }

  @Patch(':bookId')
  @Roles('admin')
  @ApiTags('admin')
  @ApiBearerAuth()
  @ApiOperation({
    operationId: 'updateBook',
    summary: 'Update book details',
    description:
      'Send only the fields to change. Stock is changed with `PATCH /books/{bookId}/stock`. The slug does not change. ' +
      'Invalidates the cache. 409 `isbn-taken`; 422 `unknown-category`.',
  })
  @ApiOkResponse({ type: BookDto })
  @ApiProblems(400, 401, 403, 404, 409, 422)
  update(@Param('bookId', UuidParam('bookId')) id: string, @Body() body: UpdateBookRequest): Promise<BookDto> {
    return this.books.update(id, body);
  }

  @Delete(':bookId')
  @Roles('admin')
  @HttpCode(204)
  @ApiTags('admin')
  @ApiBearerAuth()
  @ApiOperation({
    operationId: 'deleteBook',
    summary: 'Delete a book (soft delete)',
    description: 'Sets `deletedAt`; the book disappears from the catalog but old orders keep their item snapshot. Invalidates the cache.',
  })
  @ApiNoContentResponse({ description: 'Deleted.' })
  @ApiProblems(401, 403, 404, 422)
  async remove(@Param('bookId', UuidParam('bookId')) id: string): Promise<void> {
    await this.books.remove(id);
  }

  @Patch(':bookId/stock')
  @Roles('admin')
  @ApiTags('admin')
  @ApiBearerAuth()
  @ApiOperation({
    operationId: 'adjustBookStock',
    summary: 'Add or remove copies',
    description:
      'Changes `stock.available` by `delta` with one atomic update, so two admins can never overwrite each other. ' +
      'Reserved copies are not touched. If `available + delta` would be negative the request fails with ' +
      '`409 insufficient-stock`. The `reason` is written to the service log for auditing.',
  })
  @ApiOkResponse({ type: BookDto })
  @ApiProblems(400, 401, 403, 404, 409, 422)
  adjustStock(
    @Param('bookId', UuidParam('bookId')) id: string,
    @Body() body: StockAdjustmentRequest,
    @CurrentUser() user: AuthUser,
  ): Promise<BookDto> {
    return this.books.adjustStock(id, body.delta, body.reason, user.id);
  }
}
