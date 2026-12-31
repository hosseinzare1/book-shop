import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsIn, IsInt, IsObject, IsUUID, Max, Min, ValidateNested, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import {
  COUNTRY_CODE,
  IRAN_MOBILE,
  IRAN_MOBILE_MESSAGE,
  IsNullable,
  IsOptionalNotNull,
  POSTAL_CODE,
} from '../common/problem/validators';
import { Type } from 'class-transformer';
import { statuses, Status } from './state';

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
  @IsOptionalNotNull() @IsString() @Matches(COUNTRY_CODE, { message: 'must be an ISO 3166-1 alpha-2 code' })
  country = 'IR';
}

class CardInput {
  @ApiProperty({ enum: ['card'] })
  @IsIn(['card'])
  method: 'card';

  @ApiProperty({ pattern: '^\\d{13,19}$', writeOnly: true, example: '4242424242424242' })
  @IsString() @Matches(/^\d{13,19}$/)
  cardNumber: string;
}

class ItemInput {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  bookId: string;

  @ApiProperty({ type: 'integer', minimum: 1, maximum: 10 })
  @IsInt() @Min(1) @Max(10)
  quantity: number;
}

export class RetryPaymentRequest {
  @ApiProperty()
  @IsObject() @ValidateNested() @Type(() => CardInput)
  payment: CardInput;
}

export class CreateOrderRequest extends RetryPaymentRequest {
  @ApiProperty({ type: [ItemInput], minItems: 1, maxItems: 20 })
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(20)
  @ArrayUnique((item: ItemInput) => typeof item?.bookId === 'string' ? item.bookId.toLowerCase() : undefined)
  @ValidateNested({ each: true }) @Type(() => ItemInput)
  items: ItemInput[];

  @ApiProperty()
  @IsObject() @ValidateNested() @Type(() => AddressInput)
  shippingAddress: AddressInput;
}

export class CancelOrderRequest {
  @ApiPropertyOptional({ maxLength: 200 })
  @IsOptionalNotNull() @IsString() @MaxLength(200)
  reason?: string;
}

export class UpdateStatusRequest extends CancelOrderRequest {
  @ApiProperty({ enum: ['SHIPPED', 'DELIVERED'] })
  @IsIn(['SHIPPED', 'DELIVERED'])
  status: 'SHIPPED' | 'DELIVERED';
}

export class StatsQuery {
  @ApiPropertyOptional({ type: 'integer', minimum: 1, maximum: 90, default: 14, description: 'Tehran days, today included.' })
  @Type(() => Number) @IsInt() @Min(1) @Max(90)
  days = 14;
}

export class ListOrdersQuery {
  @ApiPropertyOptional({ enum: [...statuses] })
  @IsOptionalNotNull() @IsIn(statuses)
  status?: Status;

  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @Type(() => Number) @IsInt() @Min(1) @Max(2147483647)
  page = 1;

  @ApiPropertyOptional({ minimum: 1, maximum: 100, default: 20 })
  @Type(() => Number) @IsInt() @Min(1) @Max(100)
  limit = 20;
}

export class AdminListQuery extends ListOrdersQuery {
  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptionalNotNull() @IsString() @MaxLength(100)
  q?: string;
}
