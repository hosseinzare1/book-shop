import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { IRAN_MOBILE, IRAN_MOBILE_MESSAGE, IsNullable, IsOptionalNotNull } from '../../common/problem/validators';

export class UpdateProfileRequest {
  @ApiPropertyOptional({ minLength: 2, maxLength: 100, example: 'Sara Ahmadi' })
  @IsOptionalNotNull()
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  fullName?: string;

  @ApiPropertyOptional({ type: String, nullable: true, pattern: IRAN_MOBILE.source, example: '+989351234567' })
  @IsNullable()
  @IsString()
  @Matches(IRAN_MOBILE, { message: IRAN_MOBILE_MESSAGE })
  phone?: string | null;
}

export class ChangePasswordRequest {
  @ApiProperty({ minLength: 1, maxLength: 128, writeOnly: true })
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  currentPassword: string;

  @ApiProperty({ minLength: 8, maxLength: 128, writeOnly: true })
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  newPassword: string;
}
