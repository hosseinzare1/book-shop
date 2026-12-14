import { HttpException } from '@nestjs/common';

/** Base URI of every problem `type`. Slugs are listed in docs/api/README.md and never change. */
export const PROBLEM_BASE = 'https://bookshop.example/problems/';

/** Stable field error codes (docs/api/README.md#field-error-codes). */
export type FieldErrorCode =
  | 'required'
  | 'invalid_type'
  | 'invalid_format'
  | 'invalid_value'
  | 'too_short'
  | 'too_long'
  | 'too_small'
  | 'too_large'
  | 'not_unique'
  | 'incorrect';

export interface FieldError {
  field: string;
  code: FieldErrorCode;
  message: string;
}

/** RFC 9457 Problem Details body. `requestId` and `instance` are filled in by the filter. */
export interface ProblemBody {
  type: string;
  title: string;
  status: number;
  detail?: string;
  instance?: string;
  requestId?: string;
  errors?: FieldError[];
  [extension: string]: unknown;
}

/**
 * Throw this from any layer to return a problem+json response.
 * `slug` must be one of the documented problem types.
 */
export class ProblemException extends HttpException {
  constructor(
    readonly slug: string,
    readonly title: string,
    status: number,
    readonly detail?: string,
    readonly extensions: Record<string, unknown> = {},
    readonly headers: Record<string, string> = {},
  ) {
    super(title, status);
  }

  toBody(): ProblemBody {
    return {
      type: PROBLEM_BASE + this.slug,
      title: this.title,
      status: this.getStatus(),
      ...(this.detail ? { detail: this.detail } : {}),
      ...this.extensions,
    };
  }
}

/** Shortcuts for the problems every service uses. */
export const Problems = {
  validation: (errors: FieldError[]) =>
    new ProblemException(
      'validation-error',
      'Validation failed',
      422,
      `The request has ${errors.length} invalid field${errors.length === 1 ? '' : 's'}.`,
      { errors },
    ),
  malformed: (detail: string) => new ProblemException('malformed-request', 'Malformed request', 400, detail),
  unauthorized: (detail = 'Access token is missing, invalid or expired.') =>
    new ProblemException('unauthorized', 'Unauthorized', 401, detail),
  forbidden: (detail = 'Your role does not allow this action.') =>
    new ProblemException('forbidden', 'Forbidden', 403, detail),
  notFound: (detail = 'The resource does not exist.') => new ProblemException('not-found', 'Not found', 404, detail),
  rateLimited: (retryAfterSeconds: number) =>
    new ProblemException(
      'rate-limited',
      'Too many requests',
      429,
      `Too many attempts. Try again in ${retryAfterSeconds} s.`,
      {},
      { 'Retry-After': String(retryAfterSeconds) },
    ),
};
