import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import mongoose, { Connection, Model, mongo } from 'mongoose';
import { APP_CONFIG, AppConfig } from '../config/config';
import {
  BookDoc,
  BookSchema,
  CategoryDoc,
  CategorySchema,
  ReservationDoc,
  ReservationSchema,
  VALIDATORS,
} from './schemas';

/**
 * One Mongoose connection to product_db and the three models.
 * At startup it creates missing collections with their JSON Schema validator and ensures
 * the indexes (idempotent), so there is no separate migration step for MongoDB.
 */
@Injectable()
export class MongoService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MongoService.name);
  readonly connection: Connection;
  readonly books: Model<BookDoc>;
  readonly categories: Model<CategoryDoc>;
  readonly reservations: Model<ReservationDoc>;

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    this.connection = mongoose.createConnection(config.databaseUrl, {
      serverSelectionTimeoutMS: 3000,
      maxPoolSize: 20,
      autoIndex: false,
      autoCreate: false,
    });
    this.books = this.connection.model<BookDoc>('Book', BookSchema, 'books');
    this.categories = this.connection.model<CategoryDoc>('Category', CategorySchema, 'categories');
    this.reservations = this.connection.model<ReservationDoc>('Reservation', ReservationSchema, 'reservations');
  }

  async onModuleInit(): Promise<void> {
    await this.connection.asPromise();
    await this.ensureSchema();
  }

  async onModuleDestroy(): Promise<void> {
    await this.connection.close();
  }

  async ping(): Promise<void> {
    await this.connection.db!.admin().ping();
  }

  private async ensureSchema(): Promise<void> {
    const db = this.connection.db!;
    const existing = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name));
    for (const [name, validator] of Object.entries(VALIDATORS)) {
      if (existing.has(name)) continue;
      try {
        await db.createCollection(name, { validator, validationLevel: 'strict' });
        this.logger.log({ collection: name }, 'collection created');
      } catch (e) {
        // Another replica created it at the same moment.
        if (!(e instanceof mongo.MongoServerError && e.code === 48)) throw e;
      }
    }
    await Promise.all([this.books.createIndexes(), this.categories.createIndexes(), this.reservations.createIndexes()]);
  }
}

/** True if the error is a duplicate-key violation; `index` narrows it to one unique index. */
export function isDuplicateKey(e: unknown, index?: string): boolean {
  if (!(e instanceof mongo.MongoServerError) || e.code !== 11000) return false;
  return index ? String(e.message).includes(index) : true;
}
