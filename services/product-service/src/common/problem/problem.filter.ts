import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { Request, Response } from 'express';
import { PROBLEM_BASE, ProblemBody, ProblemException } from './problem';

/** Default slug/title for HTTP errors thrown by the framework (not by our code). */
const BY_STATUS: Record<number, [slug: string, title: string]> = {
  400: ['malformed-request', 'Malformed request'],
  401: ['unauthorized', 'Unauthorized'],
  403: ['forbidden', 'Forbidden'],
  404: ['not-found', 'Not found'],
  429: ['rate-limited', 'Too many requests'],
};

/**
 * Global exception filter: EVERY error leaves the service as RFC 9457 problem+json.
 * Unknown errors become 500 `internal-error`; their details go only to the log,
 * which the client can find by `requestId`.
 */
@Catch()
export class ProblemFilter implements ExceptionFilter {
  private readonly logger = new Logger('ProblemFilter');

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<Request>();
    const res = ctx.getResponse<Response>();
    const { body, headers } = this.toProblem(exception);

    if (body.status >= 500) {
      const err = exception instanceof Error ? exception : new Error(String(exception));
      this.logger.error({ err: { type: err.name, message: err.message } }, 'unhandled error');
      this.logger.debug({ stack: err.stack }, 'unhandled error stack');
    }

    body.instance = req.originalUrl?.split('?')[0] ?? req.url;
    const requestId = req.id ?? res.getHeader('x-request-id');
    if (requestId) body.requestId = String(requestId);

    for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
    res.status(body.status).type('application/problem+json').send(JSON.stringify(body));
  }

  private toProblem(exception: unknown): { body: ProblemBody; headers: Record<string, string> } {
    if (exception instanceof ProblemException) {
      return { body: exception.toBody(), headers: exception.headers };
    }
    // body-parser errors (invalid JSON, too large) carry `type` and `status`.
    if (isBodyParserError(exception)) {
      const status = exception.status;
      const detail =
        exception.type === 'entity.parse.failed' ? 'Request body is not valid JSON.' : exception.message;
      return { body: problem(status, detail), headers: {} };
    }
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      return { body: problem(status, status >= 500 ? undefined : exception.message), headers: {} };
    }
    return { body: problem(HttpStatus.INTERNAL_SERVER_ERROR), headers: {} };
  }
}

function problem(status: number, detail?: string): ProblemBody {
  if (status >= 500) {
    return {
      type: PROBLEM_BASE + 'internal-error',
      title: 'Internal error',
      status: 500,
      detail: 'Something went wrong. Report the requestId if it keeps happening.',
    };
  }
  const [slug, title] = BY_STATUS[status] ?? [null, null];
  return {
    type: slug ? PROBLEM_BASE + slug : 'about:blank',
    title: title ?? httpTitle(status),
    status,
    ...(detail ? { detail } : {}),
  };
}

function httpTitle(status: number): string {
  const name = HttpStatus[status];
  return name ? name.toLowerCase().replace(/(^|_)(\w)/g, (_m, sep, c) => (sep ? ' ' : '') + c.toUpperCase()) : 'Error';
}

function isBodyParserError(e: unknown): e is Error & { type: string; status: number } {
  return (
    e instanceof Error &&
    typeof (e as { type?: unknown }).type === 'string' &&
    typeof (e as { status?: unknown }).status === 'number'
  );
}
