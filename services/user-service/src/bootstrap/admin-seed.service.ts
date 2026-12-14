import { Inject, Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { PasswordService } from '../auth/password.service';
import { APP_CONFIG, AppConfig } from '../config/config';
import { PrismaService, isUniqueViolation } from '../prisma/prisma.service';

/**
 * Creates the first admin from ADMIN_EMAIL / ADMIN_PASSWORD at startup, if that email does not
 * exist yet. An existing account is never changed (its password may have been changed since).
 */
@Injectable()
export class AdminSeedService implements OnApplicationBootstrap {
  private readonly logger = new Logger(AdminSeedService.name);

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    const admin = this.config.admin;
    if (!admin) {
      this.logger.log('ADMIN_EMAIL/ADMIN_PASSWORD not set: no admin seeded');
      return;
    }
    if (await this.prisma.user.findUnique({ where: { email: admin.email }, select: { id: true } })) return;
    try {
      const user = await this.prisma.user.create({
        data: { email: admin.email, fullName: admin.fullName, role: 'admin', passwordHash: await this.passwords.hash(admin.password) },
      });
      this.logger.log({ userId: user.id }, 'admin user seeded');
    } catch (e) {
      if (!isUniqueViolation(e)) throw e; // another replica seeded it at the same time
    }
  }
}
