// A short load test of the catalog, run in CI after a deploy (Phase 12 adds the full scenarios).
import http from 'k6/http';
import { check, sleep } from 'k6';

const base = __ENV.BASE_URL || 'http://localhost:8000';

export const options = {
  vus: 5,
  duration: '20s',
  thresholds: { http_req_failed: ['rate<0.01'], http_req_duration: ['p(95)<1000'], checks: ['rate>0.99'] },
};

export default function () {
  const list = http.get(`${base}/api/books?limit=10`);
  check(list, { 'books listed': (r) => r.status === 200 && r.json('items').length > 0 });
  const id = list.status === 200 ? list.json('items.0.id') : null;
  if (id) check(http.get(`${base}/api/books/${id}`), { 'one book': (r) => r.status === 200 });
  check(http.get(`${base}/api/categories`), { categories: (r) => r.status === 200 });
  sleep(0.5);
}
