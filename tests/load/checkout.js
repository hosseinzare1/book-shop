// Customers buy one book each: order, stock, payment, confirmation. Afterwards the script cancels
// all its orders, so the stock is the same as before.
//   RATE=5 orders per second, DURATION=60 seconds
//   PAYMENT_MODE=flaky FAILURE_RATE=0.9 PAYMENT_LATENCY_MS=300 change the payment simulator for the
//   run. It is set back to "normal" at the end, also after Ctrl-C.
import { check, sleep } from 'k6';
import exec from 'k6/execution';
import http from 'k6/http';
import { Counter, Rate, Trend } from 'k6/metrics';
import {
  BASE, adminToken, auth, booksInStock, cancelOrders, limits, newCustomers, pick, placeOrder, setSimulator, setting, steady, summaryTrendStats,
} from './shop.js';

const rate = setting('RATE', 5);
const seconds = setting('DURATION', 60);
const latencyMs = setting('PAYMENT_LATENCY_MS', 0);
const mode = __ENV.PAYMENT_MODE;

const answerTime = new Trend('checkout_duration', true); // by result, see checkout()
const confirmed = new Rate('checkout_confirmed');
const soldOut = new Counter('checkout_sold_out');
const failedSlowly = new Counter('checkout_failed_slowly');
const refusedAtOnce = new Counter('checkout_refused_at_once');

export const options = {
  scenarios: steady('checkout', 'checkout', rate, seconds),
  thresholds: {
    ...limits('checkout'),
    'http_req_duration{scenario:checkout,name:checkout}': ['p(95)<500'],
    // Always true: they only make k6 print the results separately.
    'checkout_duration{result:confirmed}': ['max>=0'],
    'checkout_duration{result:failed_slowly}': ['max>=0'],
    'checkout_duration{result:refused_at_once}': ['max>=0'],
    checkout_confirmed: ['rate>=0'],
    checkout_sold_out: ['count>=0'],
    checkout_failed_slowly: ['count>=0'],
    checkout_refused_at_once: ['count>=0'],
  },
  setupTimeout: '2m',
  teardownTimeout: '5m',
  summaryTrendStats,
};

export function setup() {
  const books = booksInStock();
  const orders = rate * (seconds + 15);
  // One entry per copy, so a book with 40 copies is chosen 40 times as often as one with a single copy.
  const copies = books.flatMap((b) => Array(b.available).fill(b.id));
  if (orders > copies.length / 2) console.warn(`${orders} orders for ${copies.length} copies: expect "out of stock" answers`);
  const customers = newCustomers(20);
  if (!mode) return { copies, customers };
  const admin = adminToken();
  setSimulator(admin, { mode, failureRate: setting('FAILURE_RATE', 0), latencyMs });
  return { copies, customers, admin };
}

export function checkout({ copies, customers }) {
  const { token } = pick(customers);
  const res = placeOrder(token, pick(copies));
  check(res, { 'order confirmed or sold out': (r) => r.status === 201 || r.status === 409 });
  let result = { 201: 'confirmed', 409: 'sold_out' }[res.status] || 'error';
  // One question to Payment takes at least its latency. A faster 503 came from the open circuit breaker.
  // A slower one failed after its own three tries, or waited for the breaker's trial call.
  if (res.status === 503) result = res.timings.duration < latencyMs ? 'refused_at_once' : 'failed_slowly';
  if (exec.scenario.name === 'checkout') {
    answerTime.add(res.timings.duration, { result });
    confirmed.add(result === 'confirmed');
    if (result === 'sold_out') soldOut.add(1);
    if (result === 'refused_at_once') refusedAtOnce.add(1);
    if (result === 'failed_slowly') failedSlowly.add(1);
  }
  // The website opens the order page next.
  if (result === 'confirmed') http.get(`${BASE}/orders/${res.json('id')}`, { headers: auth(token), tags: { name: 'order' } });
}

export function teardown({ customers, admin }) {
  if (admin) {
    setSimulator(admin, { mode: 'normal' });
    sleep(16); // an open circuit breaker allows the next try after 15 s, and refunds need Payment
  }
  cancelOrders(customers);
}
