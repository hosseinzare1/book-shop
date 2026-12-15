import { applyDecorators, ParseUUIDPipe } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional, ApiResponse } from '@nestjs/swagger';
import { Problems } from './problem';

/** OpenAPI schema of the RFC 9457 body (docs only; the filter builds the real one). */
export class FieldErrorDto {
  @ApiProperty({ example: 'phone' }) field: string;
  @ApiProperty({
    enum: ['required', 'invalid_type', 'invalid_format', 'invalid_value', 'too_short', 'too_long', 'too_small', 'too_large', 'not_unique', 'incorrect'],
  })
  code: string;
  @ApiProperty({ example: 'must be an Iranian mobile number in E.164 format (+989xxxxxxxxx)' }) message: string;
}

export class ProblemDto {
  @ApiPropertyOptional({ format: 'uuid' }) orderId?: string;
  @ApiPropertyOptional() retryAfterSeconds?: number;
  @ApiProperty({ format: 'uri', example: 'https://bookshop.example/problems/not-found' }) type: string;
  @ApiProperty({ example: 'Not found' }) title: string;
  @ApiProperty({ minimum: 400, maximum: 599, example: 404 }) status: number;
  @ApiPropertyOptional() detail?: string;
  @ApiPropertyOptional({ description: 'Request path.' }) instance?: string;
  @ApiPropertyOptional() requestId?: string;
  @ApiPropertyOptional({ type: [FieldErrorDto], description: 'Only on 400/422.' }) errors?: FieldErrorDto[];
}

/** Document problem responses in one line: `@ApiProblems(401, 404, 422)`. */
export function ApiProblems(...statuses: number[]) {
  const descriptions: Record<number, string> = {
    400: '`malformed-request`: the body is not valid JSON.',
    401: '`unauthorized` (or the specific auth problem of this operation).',
    402: 'payment-declined. Retry with POST /orders/{orderId}/pay.',
    503: 'payment-unavailable, refund-unavailable or product-unavailable. See Retry-After.',
    403: '`forbidden`: the role is not allowed.',
    404: '`not-found`: does not exist or belongs to someone else.',
    409: 'out-of-stock, book-unavailable, request-in-progress or invalid-status-transition.',
    422: '`validation-error` with `errors`, invalid-card or idempotency-key-reuse.',
    429: '`rate-limited`, see `Retry-After`.',
  };
  return applyDecorators(
    ...statuses.map((status) =>
      ApiResponse({
        status,
        ...(status === 503 && { headers: { 'Retry-After': { schema: { type: 'integer' as const } } } }),
        description: descriptions[status] ?? 'Problem',
        content: { 'application/problem+json': { schema: { $ref: '#/components/schemas/ProblemDto' } } },
      }),
    ),
  );
}

/** UUID path parameter; a malformed ID is a 422 `invalid_format` on that parameter. */
export const UuidParam = (name: string) =>
  new ParseUUIDPipe({
    exceptionFactory: () => Problems.validation([{ field: name, code: 'invalid_format', message: 'must be a UUID' }]),
  });
