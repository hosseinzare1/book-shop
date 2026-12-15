import { ValidateIf } from 'class-validator';

/** Iranian mobile in E.164 (docs/api/README.md#customer-data-formats-iran). */
export const IRAN_MOBILE = /^\+989\d{9}$/;
export const IRAN_MOBILE_MESSAGE = 'must be an Iranian mobile number in E.164 format (+989xxxxxxxxx)';
export const POSTAL_CODE = /^\d{10}$/;
export const COUNTRY_CODE = /^[A-Z]{2}$/;

/**
 * For PATCH bodies: validate the field only when it is present.
 * Unlike @IsOptional(), `null` is still validated (and rejected) unless the field is nullable.
 */
export const IsOptionalNotNull = () => ValidateIf((_obj, value) => value !== undefined);

/** Present and nullable: `undefined` and `null` are both accepted without further checks. */
export const IsNullable = () => ValidateIf((_obj, value) => value !== undefined && value !== null);
