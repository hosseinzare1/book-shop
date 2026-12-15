/** Run from the repository root with the local stack up. No tokens or passwords printed. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';

const user = 'http://127.0.0.1:' + (process.env.USER_SERVICE_PORT || 4001);
const product = 'http://127.0.0.1:' + (process.env.PRODUCT_SERVICE_PORT || 4002);
const order = 'http://127.0.0.1:' + (process.env.ORDER_SERVICE_PORT || 4003);
const good = { method: 'card', cardNumber: '4242424242424242' };
let token = '';

async function post(url: string, data: object, status: number, key = randomUUID()) {
  const start = Date.now();
  const response = await fetch(url, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key,
      ...(token && { Authorization: 'Bearer ' + token }) }, body: JSON.stringify(data),
  });
  const result = await response.json() as {
    id: string; status: string | number; type: string; orderId: string; accessToken: string; payment: { status: string };
  };
  console.log(new URL(url).pathname, response.status, result.type ?? result.status ?? 'OK', Date.now() - start, 'ms');
  assert.equal(response.status, status);
  if (status === 503) assert.equal(response.headers.get('retry-after'), '15');
  return result;
}

async function breaker(expected: number) {
  const metrics = await (await fetch(order + '/metrics')).text();
  const line = metrics.split('\n').find((l) => l.startsWith('circuit_breaker_state{') && l.includes('target="payment"'));
  console.log(line);
  assert.equal(Number(line?.split(' ').at(-1)), expected);
}

async function demo() {
  const account = await post(user + '/auth/register', {
    email: randomUUID() + '@example.com', password: randomUUID(), fullName: 'Demo Customer',
  }, 201);
  token = account.accessToken;
  assert.ok(token);
  const books = await (await fetch(product + '/books?inStock=true&limit=1')).json() as { items: { id: string; stock: object }[] };
  const book = books.items[0];
  const cart = {
    items: [{ bookId: book.id, quantity: 1 }],
    shippingAddress: { recipientName: 'Sara', phone: '+989121234567', province: 'Tehran', city: 'Tehran', line1: 'Azadi', postalCode: '1458889694' },
    payment: good,
  };
  const path = order + '/orders';
  const key = randomUUID();
  const first = await post(path, cart, 201, key);
  assert.equal(first.status, 'CONFIRMED');
  assert.equal((await post(path, cart, 200, key)).id, first.id);
  assert.equal((await post(path + '/' + first.id + '/cancel', {}, 200)).payment.status, 'REFUNDED');
  const decline = await post(path, { ...cart, payment: { ...good, cardNumber: '4000000000000002' } }, 402);
  assert.ok(decline.type.endsWith('/payment-declined'));
  const checkStock = async () => {
    const current = await (await fetch(product + '/books/' + book.id)).json() as { stock: object };
    assert.deepEqual(current.stock, book.stock);
    console.log('Stock restored', current.stock);
  };
  await checkStock();
  await breaker(0);
  if (!process.argv.includes('--outage')) return;
  let id = '';
  try {
    execFileSync('docker', ['compose', 'stop', 'payment-service'], { stdio: 'inherit' });
    for (let i = 0; i < 6; i++) {
      const problem = await post(path, cart, 503);
      assert.ok(problem.type.endsWith('/payment-unavailable'));
      id = problem.orderId;
      await breaker(i < 4 ? 0 : 1);
    }
    await checkStock();
  } finally {
    execFileSync('docker', ['compose', 'start', 'payment-service'], { stdio: 'inherit' });
  }
  await sleep(16000);
  const retried = await post(path + '/' + id + '/pay', { payment: good }, 200);
  assert.equal(retried.status, 'CONFIRMED');
  await breaker(0);
  await post(path + '/' + id + '/cancel', {}, 200);
  await checkStock();
}

demo().catch((e) => { console.error(e); process.exitCode = 1; });
