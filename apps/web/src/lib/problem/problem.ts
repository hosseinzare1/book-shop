import {
  fieldErrorMessages,
  problemMessages,
  unknownErrorMessage,
  unknownFieldErrorMessage,
} from '@/messages/fa/errors';

/** RFC 9457 `application/problem+json`, as sent by every service. */
export type Problem = {
  type: string;
  title: string;
  status: number;
  detail?: string;
  requestId?: string;
  /** On checkout errors: the order that was saved although it failed. */
  orderId?: string;
  errors?: { field: string; code: string; message: string }[];
};

export const PROBLEM_BASE = 'https://bookshop.example/problems/';

/** Every failed API call throws this. `slug` is the last part of the problem's `type`. */
export class ApiError extends Error {
  readonly slug: string;
  readonly status: number;
  readonly problem?: Problem;

  constructor(slug: string, status: number, problem?: Problem) {
    super(`${status} ${slug}`);
    this.name = 'ApiError';
    this.slug = slug;
    this.status = status;
    this.problem = problem;
  }
}

export function toApiError(body: unknown, status: number): ApiError {
  const problem = body as Problem | undefined;
  if (typeof problem?.type === 'string' && problem.type.startsWith(PROBLEM_BASE)) {
    return new ApiError(problem.type.slice(PROBLEM_BASE.length), status, problem);
  }
  return new ApiError(status >= 500 ? 'service-unavailable' : 'unknown', status);
}

/** The Persian message for any error. Use it in toasts and error states. */
export function getErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return unknownErrorMessage;
  return problemMessages[error.slug] ?? unknownErrorMessage;
}

/** The Persian message for one field error code. */
export function getFieldErrorMessage(code: string): string {
  return fieldErrorMessages[code] ?? unknownFieldErrorMessage;
}
