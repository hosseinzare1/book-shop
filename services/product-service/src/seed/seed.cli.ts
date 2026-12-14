/**
 * Seed command: loads categories.json + books.json into product_db.
 *
 *   make seed                                    # in the running compose container
 *   node dist/seed/seed.cli.js [--dir <folder>]  # folder default: SEED_DIR, else the repo's scripts/seed
 */
import 'reflect-metadata';
import { join } from 'node:path';
import { NestFactory } from '@nestjs/core';
import { SeedModule } from './seed.module';
import { SeedService } from './seed.service';

async function main(): Promise<void> {
  const dirArg = process.argv.indexOf('--dir');
  const dir =
    dirArg > 0 ? process.argv[dirArg + 1] : (process.env.SEED_DIR ?? join(__dirname, '..', '..', '..', '..', 'scripts', 'seed'));
  const app = await NestFactory.createApplicationContext(SeedModule, { logger: ['error', 'warn'] });
  try {
    const result = await app.get(SeedService).seedFromDir(dir);
    console.log(
      JSON.stringify({ time: new Date().toISOString(), level: 'info', service: 'product-service', msg: 'catalog seeded', dir, ...result }),
    );
  } finally {
    await app.close();
  }
}

main().catch((e: Error) => {
  console.error(JSON.stringify({ time: new Date().toISOString(), level: 'fatal', service: 'product-service', msg: e.message }));
  process.exit(1);
});
