import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import {
  COUNTRY_CODE,
  IRAN_MOBILE,
  IRAN_MOBILE_MESSAGE,
  IsNullable,
  IsOptionalNotNull,
  POSTAL_CODE,
} from '../../common/problem/validators';
import type { Address } from '../../generated/prisma/client';

export class AddressInput {
  @ApiProperty({ minLength: 2, maxLength: 100, example: 'Sara Ahmadi' })
  @IsString() @MinLength(2) @MaxLength(100)
  recipientName: string;

  @ApiProperty({ pattern: IRAN_MOBILE.source, example: '+989121234567' })
  @IsString() @Matches(IRAN_MOBILE, { message: IRAN_MOBILE_MESSAGE })
  phone: string;

  @ApiProperty({ minLength: 2, maxLength: 50, example: 'Tehran' })
  @IsString() @MinLength(2) @MaxLength(50)
  province: string;

  @ApiProperty({ minLength: 2, maxLength: 50, example: 'Tehran' })
  @IsString() @MinLength(2) @MaxLength(50)
  city: string;

  @ApiProperty({ minLength: 3, maxLength: 200, example: 'No. 12, Azadi St.' })
  @IsString() @MinLength(3) @MaxLength(200)
  line1: string;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 200, example: 'Unit 4' })
  @IsNullable() @IsString() @MaxLength(200)
  line2?: string | null;

  @ApiProperty({ pattern: POSTAL_CODE.source, example: '1458889694' })
  @IsString() @Matches(POSTAL_CODE, { message: 'must be 10 digits' })
  postalCode: string;

  @ApiPropertyOptional({ pattern: COUNTRY_CODE.source, default: 'IR' })
  @IsOptional() @IsString() @Matches(COUNTRY_CODE, { message: 'must be an ISO 3166-1 alpha-2 code' })
  country?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional() @IsBoolean()
  isDefault?: boolean;
}

export class AddressPatch {
  @ApiPropertyOptional({ minLength: 2, maxLength: 100 })
  @IsOptionalNotNull() @IsString() @MinLength(2) @MaxLength(100)
  recipientName?: string;

  @ApiPropertyOptional({ pattern: IRAN_MOBILE.source })
  @IsOptionalNotNull() @IsString() @Matches(IRAN_MOBILE, { message: IRAN_MOBILE_MESSAGE })
  phone?: string;

  @ApiPropertyOptional({ minLength: 2, maxLength: 50 })
  @IsOptionalNotNull() @IsString() @MinLength(2) @MaxLength(50)
  province?: string;

  @ApiPropertyOptional({ minLength: 2, maxLength: 50 })
  @IsOptionalNotNull() @IsString() @MinLength(2) @MaxLength(50)
  city?: string;

  @ApiPropertyOptional({ minLength: 3, maxLength: 200 })
  @IsOptionalNotNull() @IsString() @MinLength(3) @MaxLength(200)
  line1?: string;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 200 })
  @IsNullable() @IsString() @MaxLength(200)
  line2?: string | null;

  @ApiPropertyOptional({ pattern: POSTAL_CODE.source })
  @IsOptionalNotNull() @IsString() @Matches(POSTAL_CODE, { message: 'must be 10 digits' })
  postalCode?: string;

  @ApiPropertyOptional({ pattern: COUNTRY_CODE.source })
  @IsOptionalNotNull() @IsString() @Matches(COUNTRY_CODE, { message: 'must be an ISO 3166-1 alpha-2 code' })
  country?: string;

  @ApiPropertyOptional({ description: 'Only `true` is accepted: make another address the default instead of unsetting this one.' })
  @IsOptionalNotNull() @IsBoolean()
  isDefault?: boolean;
}

export class AddressDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() recipientName: string;
  @ApiProperty({ pattern: IRAN_MOBILE.source }) phone: string;
  @ApiProperty() province: string;
  @ApiProperty() city: string;
  @ApiProperty() line1: string;
  @ApiProperty({ type: String, nullable: true }) line2: string | null;
  @ApiProperty({ pattern: POSTAL_CODE.source }) postalCode: string;
  @ApiProperty({ pattern: COUNTRY_CODE.source }) country: string;
  @ApiProperty() isDefault: boolean;
  @ApiProperty({ format: 'date-time' }) createdAt: string;
  @ApiProperty({ format: 'date-time' }) updatedAt: string;
}

export class AddressListDto {
  @ApiProperty({ type: [AddressDto], maxItems: 10 })
  items: AddressDto[];
}

export function toAddressDto(a: Address): AddressDto {
  return {
    id: a.id,
    recipientName: a.recipientName,
    phone: a.phone,
    province: a.province,
    city: a.city,
    line1: a.line1,
    line2: a.line2,
    postalCode: a.postalCode,
    country: a.country,
    isDefault: a.isDefault,
    createdAt: a.createdAt.toISOString(),
    updatedAt: a.updatedAt.toISOString(),
  };
}
