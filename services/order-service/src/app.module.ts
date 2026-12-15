import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { AuthCommonModule } from './common/auth/auth-common.module';
import { HealthController } from './common/health/health.controller';
import { LoggingModule } from './common/logging/logging.module';
import { MetricsModule } from './common/metrics/metrics.module';
import { ConfigModule } from './config/config.module';
import { EventsModule } from './events/events.module';
import { Downstream } from './grpc/downstream';
import { AdminOrdersController, OrdersController } from './orders/orders.controller';
import { OrdersService } from './orders/orders.service';
import { PrismaModule } from './prisma/prisma.module';

@Module({
  imports: [ConfigModule, LoggingModule, MetricsModule, PrismaModule, EventsModule, AuthCommonModule, ScheduleModule.forRoot()],
  controllers: [HealthController, OrdersController, AdminOrdersController],
  providers: [Downstream, OrdersService],
})
export class AppModule {}
