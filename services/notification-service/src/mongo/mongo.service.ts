import { Inject, Injectable, OnApplicationShutdown, OnModuleInit } from '@nestjs/common';
import mongoose, { Connection, Model, mongo } from 'mongoose';
import { APP_CONFIG, AppConfig } from '../config/config';
import { NotificationDoc, NotificationSchema } from './schemas';

/** One Mongoose connection to notification_db. Indexes are ensured at startup (idempotent). */
@Injectable()
export class MongoService implements OnModuleInit, OnApplicationShutdown {
  readonly connection: Connection;
  readonly notifications: Model<NotificationDoc>;

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    this.connection = mongoose.createConnection(config.databaseUrl, {
      serverSelectionTimeoutMS: 3000,
      socketTimeoutMS: 10_000,
      maxPoolSize: 20,
      autoIndex: false,
      autoCreate: false,
    });
    this.notifications = this.connection.model<NotificationDoc>('Notification', NotificationSchema, 'notifications');
  }

  async onModuleInit(): Promise<void> {
    await this.connection.asPromise();
    await this.notifications.createIndexes();
  }

  /** Runs after onModuleDestroy, in which the consumer finishes its last messages. */
  async onApplicationShutdown(): Promise<void> {
    await this.connection.close();
  }

  async ping(): Promise<void> {
    await this.connection.db!.admin().ping();
  }
}

export function isDuplicateKey(e: unknown): boolean {
  return e instanceof mongo.MongoServerError && e.code === 11000;
}

/** Server is shutting down or not accepting writes yet (seen during a restart). */
const RESTARTING_CODES = new Set([91, 189, 10107, 11600, 11602, 13435]);

/** MongoDB cannot be reached (as opposed to refusing one particular write). */
export function isMongoUnavailable(e: unknown): boolean {
  return (
    e instanceof mongo.MongoNetworkError ||
    e instanceof mongo.MongoServerSelectionError ||
    e instanceof mongo.MongoNotConnectedError ||
    e instanceof mongo.MongoTopologyClosedError ||
    e instanceof mongoose.Error.MongooseServerSelectionError ||
    (e instanceof mongo.MongoServerError && RESTARTING_CODES.has(Number(e.code))) ||
    (e instanceof Error && /buffering timed out|before initial connection/.test(e.message))
  );
}
