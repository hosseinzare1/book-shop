import { ApiProperty } from '@nestjs/swagger';
import { ROLES, Role } from '../../common/auth/auth.decorators';
import type { User } from '../../generated/prisma/client';

export class UserDto {
  @ApiProperty({ format: 'uuid', example: '0193f8a2-6c1e-7d3a-9b2f-4e5d6c7b8a90' })
  id: string;
  @ApiProperty({ format: 'email', example: 'sara@example.com' })
  email: string;
  @ApiProperty({ example: 'Sara Ahmadi' })
  fullName: string;
  @ApiProperty({ type: String, nullable: true, example: '+989121234567' })
  phone: string | null;
  @ApiProperty({ enum: ROLES })
  role: Role;
  @ApiProperty({ format: 'date-time', example: '2026-12-08T14:03:00.123Z' })
  createdAt: string;
  @ApiProperty({ format: 'date-time', example: '2026-12-08T14:03:00.123Z' })
  updatedAt: string;
}

/** Entity -> API shape. The password hash never leaves the service. */
export function toUserDto(u: User): UserDto {
  return {
    id: u.id,
    email: u.email,
    fullName: u.fullName,
    phone: u.phone,
    role: u.role as Role,
    createdAt: u.createdAt.toISOString(),
    updatedAt: u.updatedAt.toISOString(),
  };
}
