// Visitors read the catalog: lists, searches and book pages (no login).
//   RATE=100 requests per second, DURATION=60 seconds
import { catalog, limits, perMinute, setting, steady, summaryTrendStats, visitCatalog } from './shop.js';

const seconds = setting('DURATION', 60);

export const options = {
  scenarios: steady('browse', 'browse', setting('RATE', 100), seconds),
  thresholds: {
    ...limits('browse'),
    ...perMinute('browse', seconds),
    // Only to see lists, searches and book pages separately in the results.
    'http_req_duration{scenario:browse,name:list}': ['p(95)<500'],
    'http_req_duration{scenario:browse,name:search}': ['p(95)<500'],
    'http_req_duration{scenario:browse,name:book}': ['p(95)<500'],
  },
  summaryTrendStats,
};

export const setup = catalog;
export const browse = visitCatalog;
