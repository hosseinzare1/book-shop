import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { ROLES, Role } from '../../common/auth/auth.decorators';
import { UserDto } from '../../users/dto/user.dto';

/** Pagination query used by every list endpoint (docs/api/README.md: page from 1, limit 1–100). */
export class PageQuery {
  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  page: number = 1;

  @ApiPropertyOptional({ minimum: 1, maximum: 100, default: 20 })
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100)
  limit: number = 20;
}

export class ListUsersQuery extends PageQuery {
  @ApiPropertyOptional({ maxLength: 100, description: 'Matches email or full name (case-insensitive, contains).' })
  @IsOptional() @IsString() @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({ enum: ROLES })
  @IsOptional() @IsIn(ROLES)
  role?: Role;
}

export class ChangeRoleRequest {
  @ApiProperty({ enum: ROLES, example: 'admin' })
  @IsIn(ROLES)
  role: Role;
}

export class UserPageDto {
  @ApiProperty({ type: [UserDto] }) items: UserDto[];
  @ApiProperty({ minimum: 1 }) page: number;
  @ApiProperty({ minimum: 1 }) limit: number;
  @ApiProperty({ minimum: 0 }) total: number;
}
