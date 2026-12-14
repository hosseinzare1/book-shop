import { Injectable, NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { MetricsService } from './metrics.service';

/**
 * Times every request. The `route` label is the route template (`/users/me/addresses/:addressId`),
 * never the raw URL, so IDs do not explode the number of time series.
 */
@Injectable()
export class MetricsMiddleware implements NestMiddleware {
  constructor(private readonly metrics: MetricsService) {}

  use(req: Request, res: Response, next: NextFunction): void {
    const end = process.hrtime.bigint();
    res.on('finish', () => {
      // Nest answers unknown paths with a catch-all route: label those 'unmatched'.
      const path = (req.route as { path?: string } | undefined)?.path;
      const route = !path || path.includes('*') ? 'unmatched' : path;
      if (route === '/metrics') return;
      const labels = { method: req.method, route, status: String(res.statusCode) };
      this.metrics.httpRequests.inc(labels);
      this.metrics.httpDuration.observe(labels, Number(process.hrtime.bigint() - end) / 1e9);
    });
    next();
  }
}
