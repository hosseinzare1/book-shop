import { ValidateIf } from 'class-validator';

/** Category slug: lower-case kebab-case (`science-fiction`). */
export const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
/** ISBN-13 without dashes. */
export const ISBN13 = /^97[89]\d{10}$/;
/** ISO 639-1 language code. */
export const LANGUAGE = /^[a-z]{2}$/;

/**
 * For PATCH bodies: validate the field only when it is present.
 * Unlike @IsOptional(), `null` is still validated (and rejected) unless the field is nullable.
 */
export const IsOptionalNotNull = () => ValidateIf((_obj, value) => value !== undefined);

/** Present and nullable: `undefined` and `null` are both accepted without further checks. */
export const IsNullable = () => ValidateIf((_obj, value) => value !== undefined && value !== null);
