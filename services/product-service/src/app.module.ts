import { Module } from '@nestjs/common';
import { BooksModule } from './books/books.module';
import { CacheModule } from './cache/cache.module';
import { CategoriesModule } from './categories/categories.module';
import { AuthCommonModule } from './common/auth/auth-common.module';
import { HealthController } from './common/health/health.controller';
import { LoggingModule } from './common/logging/logging.module';
import { MetricsModule } from './common/metrics/metrics.module';
import { ConfigModule } from './config/config.module';
import { MongoModule } from './mongo/mongo.module';
import { StockModule } from './stock/stock.module';

@Module({
  imports: [
    // Blueprint (same in every NestJS service)
    ConfigModule,
    LoggingModule,
    MetricsModule,
    MongoModule,
    CacheModule,
    AuthCommonModule,
    // Features
    BooksModule,
    CategoriesModule,
    StockModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
