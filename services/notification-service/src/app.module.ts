import { Module } from '@nestjs/common';
import { BrokerModule } from './broker/broker.module';
import { AuthCommonModule } from './common/auth/auth-common.module';
import { HealthController } from './common/health/health.controller';
import { LoggingModule } from './common/logging/logging.module';
import { MetricsModule } from './common/metrics/metrics.module';
import { ConfigModule } from './config/config.module';
import { MongoModule } from './mongo/mongo.module';
import { NotificationsModule } from './notifications/notifications.module';

@Module({
  imports: [
    // Blueprint (same in every NestJS service)
    ConfigModule,
    LoggingModule,
    MetricsModule,
    MongoModule,
    BrokerModule,
    AuthCommonModule,
    // Feature
    NotificationsModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
