import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { IRAN_MOBILE, IRAN_MOBILE_MESSAGE } from '../../common/problem/validators';
import { UserDto } from '../../users/dto/user.dto';

const normalizeEmail = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

export class RegisterRequest {
  @ApiProperty({ format: 'email', maxLength: 254, example: 'sara@example.com' })
  @Transform(normalizeEmail)
  @IsString()
  @MaxLength(254)
  @IsEmail({}, { message: 'must be a valid email address' })
  email: string;

  @ApiProperty({ minLength: 8, maxLength: 128, writeOnly: true, example: 'correct-horse-battery' })
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password: string;

  @ApiProperty({ minLength: 2, maxLength: 100, example: 'Sara Ahmadi' })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  fullName: string;

  @ApiPropertyOptional({ pattern: IRAN_MOBILE.source, example: '+989121234567' })
  @IsOptional()
  @IsString()
  @Matches(IRAN_MOBILE, { message: IRAN_MOBILE_MESSAGE })
  phone?: string;
}

export class LoginRequest {
  @ApiProperty({ format: 'email', example: 'sara@example.com' })
  @Transform(normalizeEmail)
  @IsString()
  @MaxLength(254)
  @IsEmail({}, { message: 'must be a valid email address' })
  email: string;

  @ApiProperty({ minLength: 1, maxLength: 128, writeOnly: true, example: 'correct-horse-battery' })
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  password: string;
}

export class RefreshRequest {
  @ApiProperty({ minLength: 32, maxLength: 256 })
  @IsString()
  @MinLength(32)
  @MaxLength(256)
  refreshToken: string;
}

export class TokenPairDto {
  @ApiProperty({ description: 'RS256 JWT, valid 15 minutes.' })
  accessToken: string;
  @ApiProperty({ description: 'Opaque random string, valid 7 days, rotated on every refresh.' })
  refreshToken: string;
  @ApiProperty({ enum: ['Bearer'] })
  tokenType: 'Bearer';
  @ApiProperty({ description: 'Access token lifetime in seconds.', example: 900 })
  expiresIn: number;
}

export class AuthResultDto extends TokenPairDto {
  @ApiProperty({ type: UserDto })
  user: UserDto;
}
