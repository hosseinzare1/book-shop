/** The customer's story from registration to refund, through the gateway (`make e2e`). */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { email, expectStatus, login, newCustomer, waitFor } from './shop.ts';

const GOOD_CARD = '4242424242424242';
const DECLINED_CARD = '4000000000000002';

test('register, login, search, order, email, cancel, refund', async (t) => {
  const customer = newCustomer();
  let token = '';
  let book: { id: string; title: string; price: { amountMinor: number }; stock: { available: number; reserved: number }; soldCount: number };
  let orderId = '';

  const stock = async () => (await expectStatus(200, `/api/books/${book.id}`)).body.stock;
  const sold = async () => (await expectStatus(200, `/api/books/${book.id}`)).body.soldCount;
  const order = (cardNumber: string, idempotencyKey: string) => ({
    method: 'POST',
    token,
    headers: { 'idempotency-key': idempotencyKey },
    body: {
      items: [{ bookId: book.id, quantity: 1 }],
      shippingAddress: {
        recipientName: 'Sara Ahmadi', phone: '+989121234567', province: 'Tehran', city: 'Tehran', line1: 'Azadi', postalCode: '1458889694',
      },
      payment: { method: 'card', cardNumber },
    },
  });

  await t.test('registers and receives a welcome email', async () => {
    await expectStatus(201, '/api/auth/register', { method: 'POST', body: customer });
    await email(customer.email, 'به بوک‌شاپ خوش آمدید');
  });

  await t.test('logs in and reads the profile', async () => {
    const reply = await login(customer.email, customer.password);
    assert.equal(reply.status, 200);
    token = reply.body.accessToken;
    assert.equal((await expectStatus(200, '/api/users/me', { token })).body.email, customer.email);
  });

  await t.test('searches the catalog without a token', async () => {
    const { body } = await expectStatus(200, '/api/books?q=harry&inStock=true&limit=1');
    assert.equal(body.items.length, 1);
    book = body.items[0];
  });

  await t.test('places an order; the same Idempotency-Key does not order twice', async () => {
    const key = randomUUID();
    const first = await expectStatus(201, '/api/orders', order(GOOD_CARD, key));
    orderId = first.body.id;
    assert.equal(first.body.total.amountMinor, book.price.amountMinor);
    const again = await expectStatus(200, '/api/orders', order(GOOD_CARD, key));
    assert.equal(again.body.id, orderId);
  });

  await t.test('polls the order until it is confirmed, and one copy has left the stock', async () => {
    await waitFor('status CONFIRMED', async () => {
      const { body } = await expectStatus(200, `/api/orders/${orderId}`, { token });
      return body.status === 'CONFIRMED' || undefined;
    });
    assert.equal((await stock()).available, book.stock.available - 1);
    assert.equal(await sold(), book.soldCount + 1);
  });

  await t.test('receives the confirmation email and an SMS', async () => {
    await email(customer.email, 'سفارش شما ثبت شد');
    await waitFor('the SMS in the notification history', async () => {
      const { body } = await expectStatus(200, '/api/notifications/me', { token });
      return (body.items as { channel: string; status: string }[]).find((n) => n.channel === 'sms' && n.status === 'SENT');
    });
  });

  await t.test('cancels the order: the payment is refunded and the copy returns', async () => {
    const { body } = await expectStatus(200, `/api/orders/${orderId}/cancel`, { method: 'POST', token, body: {} });
    assert.equal(body.status, 'CANCELLED');
    assert.equal(body.payment.status, 'REFUNDED');
    const payments = await expectStatus(200, `/api/payments?orderId=${orderId}`, { token });
    assert.deepEqual((payments.body.items ?? payments.body).map((p: { status: string }) => p.status), ['REFUNDED']);
    assert.deepEqual(await stock(), book.stock);
    assert.equal(await sold(), book.soldCount);
    await email(customer.email, 'سفارش شما لغو شد');
  });

  await t.test('gets 402 for a declined card, and the stock does not change', async () => {
    const { body } = await expectStatus(402, '/api/orders', order(DECLINED_CARD, randomUUID()));
    assert.match(body.type, /\/payment-declined$/);
    assert.deepEqual(await stock(), book.stock);
    await email(customer.email, 'پرداخت سفارش شما انجام نشد');
  });
});
