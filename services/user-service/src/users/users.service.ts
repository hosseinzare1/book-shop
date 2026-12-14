import { Injectable } from '@nestjs/common';
import { Problems } from '../common/problem/problem';
import { PasswordService } from '../auth/password.service';
import type { User } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ChangePasswordRequest, UpdateProfileRequest } from './dto/profile.dto';

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
  ) {}

  /** The token can outlive the user (deleted by hand): then the token is no longer valid. */
  async get(userId: string): Promise<User> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw Problems.unauthorized('The user of this token no longer exists.');
    return user;
  }

  async update(userId: string, patch: UpdateProfileRequest): Promise<User> {
    if (patch.fullName === undefined && patch.phone === undefined) {
      throw Problems.validation([{ field: '', code: 'required', message: 'send at least one of fullName, phone' }]);
    }
    await this.get(userId);
    return this.prisma.user.update({
      where: { id: userId },
      data: { fullName: patch.fullName, phone: patch.phone },
    });
  }

  /** On success every refresh token is revoked, so other devices must log in again. */
  async changePassword(userId: string, body: ChangePasswordRequest): Promise<void> {
    const user = await this.get(userId);
    if (!(await this.passwords.verify(user.passwordHash, body.currentPassword))) {
      throw Problems.validation([{ field: 'currentPassword', code: 'incorrect', message: 'current password is incorrect' }]);
    }
    const passwordHash = await this.passwords.hash(body.newPassword);
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: userId }, data: { passwordHash } }),
      this.prisma.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } }),
    ]);
  }
}
