import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import { stdTimeFunctions } from 'pino';
import { APP_CONFIG, AppConfig } from '../../config/config';

export const REQUEST_ID_HEADER = 'x-request-id';
const MAX_REQUEST_ID_LENGTH = 128;
const QUIET_PATHS = new Set(['/health/live', '/health/ready', '/metrics']);

/**
 * Use the caller's X-Request-ID (if sane) or create one, and echo it in the response.
 * Runs as the very first middleware (app.setup.ts), so even requests rejected by the
 * body parser have an ID; pino-http then reuses `req.id`.
 */
export function requestIdFor(req: IncomingMessage & { id?: unknown }, res: ServerResponse): string {
  if (typeof req.id === 'string') return req.id;
  const incoming = req.headers[REQUEST_ID_HEADER];
  const id =
    typeof incoming === 'string' && incoming.length > 0 && incoming.length <= MAX_REQUEST_ID_LENGTH
      ? incoming
      : randomUUID();
  res.setHeader('X-Request-ID', id);
  req.id = id;
  return id;
}

/**
 * Structured JSON logs (CLAUDE.md "Logging"): every line has time (ISO UTC), level, service,
 * msg and requestId. One access log line per request with method, path, status, durationMs.
 * Secrets are redacted; health/metrics probes are not logged.
 */
@Module({
  imports: [
    LoggerModule.forRootAsync({
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) => ({
        pinoHttp: {
          level: config.logLevel,
          base: { service: config.serviceName },
          timestamp: stdTimeFunctions.isoTime,
          formatters: { level: (label: string) => ({ level: label }) },
          genReqId: requestIdFor,
          customAttributeKeys: { reqId: 'requestId', responseTime: 'durationMs' },
          // Bound to req.log, so every line logged while handling a request carries the ID.
          customProps: (req: IncomingMessage & { id?: unknown }) => ({ requestId: req.id }),
          autoLogging: { ignore: (req: IncomingMessage) => QUIET_PATHS.has((req.url ?? '').split('?')[0]) },
          redact: {
            paths: ['req.headers.authorization', 'req.headers.cookie', 'password', 'refreshToken', 'accessToken'],
            censor: '[redacted]',
          },
          serializers: {
            req: (req: { method: string; url: string }) => ({ method: req.method, path: req.url.split('?')[0] }),
            res: (res: { statusCode: number }) => ({ status: res.statusCode }),
          },
          customSuccessMessage: (req: IncomingMessage, res: ServerResponse) =>
            `${req.method} ${(req.url ?? '').split('?')[0]} ${res.statusCode}`,
          customErrorMessage: (req: IncomingMessage, res: ServerResponse) =>
            `${req.method} ${(req.url ?? '').split('?')[0]} ${res.statusCode}`,
          customLogLevel: (_req: IncomingMessage, res: ServerResponse, err?: Error) =>
            err || res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info',
        },
      }),
    }),
  ],
})
export class LoggingModule {}
