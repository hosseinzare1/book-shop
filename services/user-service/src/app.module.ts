import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerModule } from '@nestjs/throttler';
import { AddressesModule } from './addresses/addresses.module';
import { AdminModule } from './admin/admin.module';
import { AuthModule } from './auth/auth.module';
import { AdminSeedService } from './bootstrap/admin-seed.service';
import { AuthCommonModule } from './common/auth/auth-common.module';
import { HealthController } from './common/health/health.controller';
import { LoggingModule } from './common/logging/logging.module';
import { MetricsModule } from './common/metrics/metrics.module';
import { APP_CONFIG, AppConfig } from './config/config';
import { ConfigModule } from './config/config.module';
import { EventsModule } from './events/events.module';
import { PrismaModule } from './prisma/prisma.module';
import { UsersModule } from './users/users.module';

@Module({
  imports: [
    // Blueprint (same in every NestJS service)
    ConfigModule,
    LoggingModule,
    MetricsModule,
    PrismaModule,
    EventsModule,
    AuthCommonModule,
    ScheduleModule.forRoot(),
    ThrottlerModule.forRootAsync({
      inject: [APP_CONFIG],
      useFactory: (c: AppConfig) => [{ ttl: c.loginRateLimit.windowSeconds * 1000, limit: c.loginRateLimit.limit }],
    }),
    // Features
    AuthModule,
    UsersModule,
    AddressesModule,
    AdminModule,
  ],
  controllers: [HealthController],
  providers: [AdminSeedService],
})
export class AppModule {}
