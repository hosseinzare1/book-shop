// Shared by the k6 scripts: test customers, books with stock, catalog traffic and cleaning up.
// Everything goes through the gateway, as a browser would.
import http from 'k6/http';
import { check, fail, sleep } from 'k6';
import exec from 'k6/execution';

export const BASE = `${__ENV.BASE_URL || 'http://localhost:8000'}/api`;
const JSON_TYPE = { 'Content-Type': 'application/json' };
export const auth = (token) => ({ ...JSON_TYPE, Authorization: `Bearer ${token}` });

export const pick = (list) => list[Math.floor(Math.random() * list.length)];
/** Prefers the start of the list, as customers prefer popular books. */
export const pickPopular = (list) => list[Math.floor(Math.random() ** 2 * list.length)];

/** A number from the environment, e.g. RATE=20. */
export const setting = (name, fallback) => Number(__ENV[name] || fallback);

/**
 * Traffic at a fixed rate: a slow shop gets the same number of requests as a fast one, so two runs
 * can be compared. The first 15 s warm up caches and connections and are not measured.
 */
export function steady(name, exec, rate, seconds) {
  const load = { executor: 'constant-arrival-rate', exec, rate, timeUnit: '1s', preAllocatedVUs: Math.min(rate * 2, 300), maxVUs: 600 };
  return {
    warmup: { ...load, duration: '15s', gracefulStop: '0s' },
    [name]: { ...load, duration: `${seconds}s`, startTime: '15s' },
  };
}

/** The limits of ROADMAP Phase 12, for the measured scenario only (not setup, warm-up or teardown). */
export const limits = (scenario) => ({
  [`http_req_duration{scenario:${scenario}}`]: ['p(95)<500'],
  [`http_req_failed{scenario:${scenario}}`]: ['rate<0.01'],
  [`http_reqs{scenario:${scenario}}`]: ['count>0'],
});

/** Shows every minute of a long run separately, e.g. before and after the autoscaler reacted. */
export const perMinute = (scenario, seconds) =>
  Object.fromEntries(
    Array.from({ length: Math.ceil(seconds / 60) }, (_, i) => [`http_req_duration{scenario:${scenario},minute:${i + 1}}`, ['max>=0']]),
  );

export const summaryTrendStats = ['avg', 'med', 'p(90)', 'p(95)', 'p(99)', 'max'];

// ------------------------------------------------------------------------------------ catalog

const LISTS = [
  'limit=20', 'limit=20&page=2', 'limit=20&page=3', 'limit=20&sort=price_asc', 'limit=20&sort=price_desc', 'limit=20&sort=newest',
  'limit=20&inStock=true', 'limit=20&inStock=true&page=2', 'limit=20&minPrice=1000000&maxPrice=5000000',
];
const WORDS = ['history', 'love', 'war', 'science', 'world', 'life', 'house', 'secret', 'king', 'time', 'stories', 'art', 'night', 'girl', 'power'];

/** What the catalog test needs: category names and the books that visitors open. */
export function catalog() {
  const categories = http.get(`${BASE}/categories`).json('items').map((c) => c.slug);
  const books = booksInStock().map((b) => b.id);
  return { categories, books };
}

/** One request of a visitor: 40% lists, 25% searches, 30% book pages, 5% categories. */
export function visitCatalog({ categories, books }) {
  const dice = Math.random();
  let page, name;
  if (dice < 0.2) [name, page] = ['list', `/books?${pickPopular(LISTS)}`];
  else if (dice < 0.4) [name, page] = ['list', `/books?limit=20&category=${pickPopular(categories)}`];
  else if (dice < 0.65) [name, page] = ['search', `/books?limit=20&q=${pickPopular(WORDS)}`];
  else if (dice < 0.95) [name, page] = ['book', `/books/${pickPopular(books)}`];
  else [name, page] = ['categories', '/categories'];
  // One name for all book pages, otherwise k6 keeps separate numbers for each address.
  const minute = Math.floor((Date.now() - exec.scenario.startTime) / 60_000) + 1;
  const res = http.get(BASE + page, { tags: { name, minute } });
  check(res, { 'status 200': (r) => r.status === 200 });
}

/** Every book with copies left, the largest stock first. */
export function booksInStock() {
  const books = [];
  for (let page = 1, total = 1; books.length < total && page < 20; page++) {
    const res = http.get(`${BASE}/books?inStock=true&limit=100&page=${page}`);
    if (res.status !== 200) fail(`cannot read the catalog: ${res.status}`);
    total = res.json('total');
    for (const b of res.json('items')) books.push({ id: b.id, available: b.stock.available });
  }
  return books.sort((a, b) => b.available - a.available);
}

// ----------------------------------------------------------------------------------- customers

/** Registration already returns a token, so test customers never use up the login limit. */
export function newCustomers(count) {
  return Array.from({ length: count }, () => {
    const customer = { email: `loadtest-${crypto.randomUUID()}@example.com`, password: crypto.randomUUID(), fullName: 'Load Test' };
    const res = http.post(`${BASE}/auth/register`, JSON.stringify(customer), { headers: JSON_TYPE });
    if (res.status !== 201) fail(`cannot register: ${res.status} ${res.body}`);
    return { token: res.json('accessToken') };
  });
}

/** The only login of a test. Kong allows 20 per minute and address. */
export function adminToken() {
  const body = JSON.stringify({ email: __ENV.ADMIN_EMAIL, password: __ENV.ADMIN_PASSWORD });
  const res = http.post(`${BASE}/auth/login`, body, { headers: JSON_TYPE });
  if (res.status !== 200) fail(`admin login: ${res.status}`);
  return res.json('accessToken');
}

export function setSimulator(token, config) {
  const res = http.put(`${BASE}/admin/simulation`, JSON.stringify(config), { headers: auth(token) });
  if (res.status !== 200) fail(`cannot change the payment simulator: ${res.status} ${res.body}`);
}

export function placeOrder(token, bookId) {
  const order = {
    items: [{ bookId, quantity: 1 }],
    payment: { method: 'card', cardNumber: '4242424242424242' },
    shippingAddress: { recipientName: 'Load Test', phone: '+989121234567', province: 'Tehran', city: 'Tehran', line1: 'Azadi', postalCode: '1458889694' },
  };
  return http.post(`${BASE}/orders`, JSON.stringify(order), {
    headers: { ...auth(token), 'Idempotency-Key': crypto.randomUUID() },
    // Sold out is a correct answer, not an error of the shop. checkout.js counts it separately.
    responseCallback: http.expectedStatuses(201, 409),
    tags: { name: 'checkout' },
  });
}

/** Cancels every open order of these customers: the money is refunded and the copies return. */
export function cancelOrders(customers) {
  let cancelled = 0;
  let open = 0;
  for (let round = 1; round <= 5; round++) {
    open = 0;
    for (const { token } of customers) {
      for (const status of ['CONFIRMED', 'PAYMENT_FAILED']) {
        // A cancelled order leaves the list, so the first page is always the next one.
        for (let page = 0; page < 20; page++) {
          const orders = http.get(`${BASE}/orders?status=${status}&limit=100`, { headers: auth(token) }).json('items') || [];
          if (!orders.length) break;
          const calls = orders.map(({ id }) => ['POST', `${BASE}/orders/${id}/cancel`, '{}', { headers: auth(token), tags: { name: 'cancel' } }]);
          const done = http.batch(calls).filter((r) => r.status === 200).length;
          cancelled += done;
          open += orders.length - done;
          if (done < orders.length) break;
        }
      }
    }
    if (!open) break;
    sleep(5);
  }
  console.log(`cancelled ${cancelled} test orders, ${open} still open`);
  if (open) fail(`${open} test orders are still open`);
}
