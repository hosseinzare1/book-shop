import { Module } from '@nestjs/common';
import { CacheModule } from '../cache/cache.module';
import { MetricsModule } from '../common/metrics/metrics.module';
import { ConfigModule } from '../config/config.module';
import { MongoModule } from '../mongo/mongo.module';
import { SeedService } from './seed.service';

/** Just what the seed command needs: no HTTP, no gRPC, no guards. */
@Module({
  imports: [ConfigModule, MetricsModule, MongoModule, CacheModule],
  providers: [SeedService],
})
export class SeedModule {}
