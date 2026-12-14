import { Injectable, Logger } from '@nestjs/common';
import { ProblemException, Problems } from '../common/problem/problem';
import { Role } from '../common/auth/auth.decorators';
import { Prisma, User } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ListUsersQuery } from './dto/admin.dto';

@Injectable()
export class AdminUsersService {
  private readonly logger = new Logger(AdminUsersService.name);

  constructor(private readonly prisma: PrismaService) {}

  async list(query: ListUsersQuery): Promise<{ items: User[]; total: number }> {
    const q = query.q?.trim();
    const where: Prisma.UserWhereInput = {
      ...(query.role ? { role: query.role } : {}),
      ...(q
        ? { OR: [{ email: { contains: q, mode: 'insensitive' } }, { fullName: { contains: q, mode: 'insensitive' } }] }
        : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.user.count({ where }),
    ]);
    return { items, total };
  }

  /** An admin cannot change their own role, so at least one admin always remains. */
  async changeRole(callerId: string, userId: string, role: Role): Promise<User> {
    if (callerId === userId) {
      throw new ProblemException('cannot-change-own-role', 'Cannot change own role', 409, 'Ask another admin to change your role.');
    }
    const existing = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!existing) throw Problems.notFound('User not found.');
    const user = await this.prisma.user.update({ where: { id: userId }, data: { role } });
    this.logger.log({ userId, adminId: callerId, from: existing.role, to: role }, 'user role changed');
    return user;
  }
}
