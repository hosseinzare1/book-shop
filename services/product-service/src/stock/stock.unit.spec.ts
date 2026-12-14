import { Metadata, status } from '@grpc/grpc-js';
import { RpcException } from '@nestjs/microservices';
import { mongo } from 'mongoose';
import { hashOf } from '../cache/cache.service';
import { toRpcException } from './stock.grpc.controller';
import { StockError, normalizeItems } from './stock.service';

const BOOK = '0193f8a2-6c1e-7d3a-9b2f-4e5d6c7b8a90';
const BOOK2 = '0193f8a2-6c1e-7d3a-9b2f-4e5d6c7b8a91';

describe('normalizeItems (ReserveStock request checks)', () => {
  it('accepts 1-20 distinct books with quantity 1-10 and lower-cases IDs', () => {
    expect(normalizeItems([{ bookId: BOOK.toUpperCase(), quantity: 2 }])).toEqual([{ bookId: BOOK, quantity: 2 }]);
  });

  it.each([
    ['no items', []],
    ['21 items', Array.from({ length: 21 }, () => ({ bookId: BOOK, quantity: 1 }))],
    ['quantity 0', [{ bookId: BOOK, quantity: 0 }]],
    ['quantity 11', [{ bookId: BOOK, quantity: 11 }]],
    ['bad UUID', [{ bookId: 'x', quantity: 1 }]],
    ['same book twice', [{ bookId: BOOK, quantity: 1 }, { bookId: BOOK.toUpperCase(), quantity: 1 }]],
  ])('rejects %s as invalid_argument', (_name, items) => {
    expect(() => normalizeItems(items)).toThrow(expect.objectContaining({ kind: 'invalid_argument' }));
  });

  it('accepts several different books', () => {
    expect(normalizeItems([{ bookId: BOOK, quantity: 1 }, { bookId: BOOK2, quantity: 10 }])).toHaveLength(2);
  });
});

describe('toRpcException', () => {
  const logger = { error: jest.fn() };
  const err = (e: unknown) => (toRpcException(e, 'ReserveStock', logger).getError() as { code: number; message: string; metadata?: Metadata });

  it('maps business failures to status codes with trailing metadata', () => {
    const e = err(new StockError('failed_precondition', 'Only 1 copies', 'out_of_stock', BOOK, 1));
    expect(e.code).toBe(status.FAILED_PRECONDITION);
    expect(e.metadata!.get('error-reason')).toEqual(['out_of_stock']);
    expect(e.metadata!.get('book-id')).toEqual([BOOK]);
    expect(e.metadata!.get('available')).toEqual(['1']);
    expect(err(new StockError('not_found', 'none')).code).toBe(status.NOT_FOUND);
    expect(err(new StockError('invalid_argument', 'bad')).code).toBe(status.INVALID_ARGUMENT);
    expect(logger.error).not.toHaveBeenCalled();
  });

  it('maps an unreachable database to UNAVAILABLE (retryable) and hides other errors', () => {
    expect(err(new mongo.MongoNetworkError('connection refused')).code).toBe(status.UNAVAILABLE);
    const internal = err(new Error('secret detail'));
    expect(internal).toEqual({ code: status.INTERNAL, message: 'Internal error.' });
    expect(logger.error).toHaveBeenCalledTimes(2);
    expect(toRpcException(new Error('x'), 'm', logger)).toBeInstanceOf(RpcException);
  });
});

describe('hashOf (cache keys)', () => {
  it('ignores key order and undefined values', () => {
    expect(hashOf({ a: 1, b: 'x', c: undefined })).toBe(hashOf({ b: 'x', a: 1 }));
    expect(hashOf({ a: 1 })).not.toBe(hashOf({ a: 2 }));
  });
});
