// A sudden rush on the catalog, for example after an advertisement: quiet, twenty times as many
// requests within 5 seconds, quiet again.
//   RATE=50 requests per second in quiet times, PEAK=20 times as many in the rush
import { catalog, limits, setting, summaryTrendStats, visitCatalog } from './shop.js';

const quiet = setting('RATE', 50);
const peak = quiet * setting('PEAK', 20);

export const options = {
  scenarios: {
    spike: {
      executor: 'ramping-arrival-rate',
      exec: 'browse',
      startRate: quiet,
      timeUnit: '1s',
      preAllocatedVUs: 200,
      maxVUs: 600,
      stages: [
        { target: quiet, duration: '15s' },
        { target: peak, duration: '5s' },
        { target: peak, duration: '30s' },
        { target: quiet, duration: '5s' },
        { target: quiet, duration: '15s' },
      ],
    },
  },
  thresholds: limits('spike'),
  summaryTrendStats,
};

export const setup = catalog;
export const browse = visitCatalog;
