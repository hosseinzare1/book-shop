import { ValidationPipe } from '@nestjs/common';
import { ValidationError } from 'class-validator';
import { FieldError, FieldErrorCode, Problems } from './problem';

/**
 * class-validator constraint name -> stable field error code.
 * Custom constraints (see validators.ts) use the code itself as their name.
 */
const CODE_BY_CONSTRAINT: Record<string, FieldErrorCode> = {
  isDefined: 'required',
  isNotEmpty: 'required',
  isString: 'invalid_type',
  isBoolean: 'invalid_type',
  isInt: 'invalid_type',
  isNumber: 'invalid_type',
  isEmail: 'invalid_format',
  isUuid: 'invalid_format',
  matches: 'invalid_format',
  isIn: 'invalid_value',
  isEnum: 'invalid_value',
  equals: 'invalid_value',
  notEquals: 'invalid_value',
  isUrl: 'invalid_format',
  isArray: 'invalid_type',
  isObject: 'invalid_type',
  nestedValidation: 'invalid_type',
  arrayMinSize: 'too_short',
  arrayMaxSize: 'too_long',
  arrayUnique: 'not_unique',
  minLength: 'too_short',
  maxLength: 'too_long',
  min: 'too_small',
  max: 'too_large',
  incorrect: 'incorrect',
};

/** When several constraints fail on one field we report the most basic one. */
const PRIORITY: FieldErrorCode[] = [
  'required',
  'invalid_type',
  'invalid_format',
  'invalid_value',
  'too_short',
  'too_long',
  'too_small',
  'too_large',
  'not_unique',
  'incorrect',
];

export function toFieldErrors(errors: ValidationError[], parent = ''): FieldError[] {
  const out: FieldError[] = [];
  for (const err of errors) {
    const field = parent ? `${parent}.${err.property}` : err.property;
    if (err.constraints) {
      const candidates = Object.entries(err.constraints).map(([name, message]) => ({
        code: CODE_BY_CONSTRAINT[name] ?? 'invalid_value',
        message,
      }));
      // A missing value is always "required", whatever constraint noticed it first.
      const missing = err.value === undefined || err.value === null;
      const best = missing
        ? { code: 'required' as const, message: `${err.property} is required` }
        : candidates.sort((a, b) => PRIORITY.indexOf(a.code) - PRIORITY.indexOf(b.code))[0];
      out.push({ field, code: best.code, message: best.message });
    }
    if (err.children?.length) out.push(...toFieldErrors(err.children, field));
  }
  return out;
}

/**
 * The global validation pipe of every service:
 * - transforms plain JSON into DTO classes (and query strings into numbers where declared),
 * - strips properties that the DTO does not declare,
 * - turns failures into `422 validation-error` with stable codes.
 */
export function createValidationPipe(): ValidationPipe {
  return new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidUnknownValues: true,
    validationError: { target: false, value: true },
    exceptionFactory: (errors) => Problems.validation(toFieldErrors(errors)),
  });
}
