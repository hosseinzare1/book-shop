import { CreateOrderRequest, ListOrdersQuery } from '../../orders/input';
import { createValidationPipe } from './validation';

const pipe = createValidationPipe();
describe('order validation', () => {
  it('explains nested fields and duplicate books', async () => {
    const item = { bookId: '0193f8a2-6c1e-7d3a-9b2f-4e5d6c7b8a90', quantity: 11 };
    await expect(pipe.transform({ items: [item, item] }, { type: 'body', metatype: CreateOrderRequest }))
      .rejects.toMatchObject({ slug: 'validation-error', extensions: { errors: expect.arrayContaining([
        expect.objectContaining({ field: 'items[0].quantity', code: 'too_large' }),
        expect.objectContaining({ field: 'items', code: 'not_unique' }),
        expect.objectContaining({ field: 'payment', code: 'required' }),
      ]) } });
  });

  it('converts and limits pagination', async () => {
    const opts = { type: 'query' as const, metatype: ListOrdersQuery };
    await expect(pipe.transform({ page: '2' }, opts)).resolves.toMatchObject({ page: 2, limit: 20 });
    await expect(pipe.transform({ limit: '101' }, opts)).rejects.toMatchObject({ slug: 'validation-error' });
  });
});
