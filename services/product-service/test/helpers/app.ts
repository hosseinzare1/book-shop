import { createServer } from 'node:net';
import { join } from 'node:path';
import * as grpc from '@grpc/grpc-js';
import * as protoLoader from '@grpc/proto-loader';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { SignJWT, importPKCS8 } from 'jose';
import { GenericContainer, StartedTestContainer, Wait } from 'testcontainers';
import { AppModule } from '../../src/app.module';
import { configureApp, grpcOptions } from '../../src/app.setup';
import { APP_CONFIG, AppConfig } from '../../src/config/config';
import { MongoService } from '../../src/mongo/mongo.service';
import { SeedCategory } from '../../src/seed/seed.service';
import { writeTestKeys } from './keys';

export const MONGO_IMAGE = 'mongo:9.0.8';
export const REDIS_IMAGE = 'redis:8.12.1-alpine';
const REDIS_PASSWORD = 'test-redis-pw';

export const CATEGORIES: SeedCategory[] = [
  { slug: 'fantasy', name: 'فانتزی', sortOrder: 10 },
  { slug: 'science-fiction', name: 'علمی‌تخیلی', sortOrder: 20 },
];

export interface TestEnv {
  app: NestExpressApplication;
  mongo: MongoService;
  mongoContainer: StartedTestContainer;
  redisContainer: StartedTestContainer;
  grpcPort: number;
  token: (role: 'admin' | 'customer') => Promise<string>;
  close: () => Promise<void>;
}

/** Real MongoDB + Redis (Testcontainers), the whole app over HTTP AND gRPC on a free port. */
export async function startTestApp(): Promise<TestEnv> {
  // Same versions as docker-compose.yml. MongoDB runs as a single node, like in compose.
  const [mongoContainer, redisContainer] = await Promise.all([
    new GenericContainer(MONGO_IMAGE).withExposedPorts(27017).withWaitStrategy(Wait.forLogMessage(/Waiting for connections/)).start(),
    new GenericContainer(REDIS_IMAGE)
      .withExposedPorts(6379)
      .withCommand(['redis-server', '--requirepass', REDIS_PASSWORD])
      .withWaitStrategy(Wait.forLogMessage(/Ready to accept connections/))
      .start(),
  ]);

  const keys = await writeTestKeys();
  const grpcPort = await freePort();
  Object.assign(process.env, {
    NODE_ENV: 'test',
    LOG_LEVEL: 'silent',
    PRODUCT_DB_URL: `mongodb://${mongoContainer.getHost()}:${mongoContainer.getMappedPort(27017)}/product_db`,
    REDIS_URL: `redis://:${REDIS_PASSWORD}@${redisContainer.getHost()}:${redisContainer.getMappedPort(6379)}`,
    JWT_PUBLIC_KEY_FILE: keys.publicFile,
    GRPC_PORT: String(grpcPort),
  });

  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>();
  configureApp(app);
  app.connectMicroservice(grpcOptions(app.get<AppConfig>(APP_CONFIG)));
  await app.startAllMicroservices();
  await app.init();

  const mongo = app.get(MongoService);
  await mongo.categories.insertMany(CATEGORIES.map((c) => ({ _id: c.slug, name: c.name, sortOrder: c.sortOrder })));

  const privateKey = await importPKCS8(keys.privatePem, 'RS256');
  const token = (role: 'admin' | 'customer') =>
    new SignJWT({ email: `${role}@bookshop.test`, name: role, role })
      .setProtectedHeader({ alg: 'RS256' })
      .setIssuer('bookshop-user-service')
      .setAudience('bookshop')
      .setSubject('0193f8a2-6c1e-7d3a-9b2f-4e5d6c7b8a90')
      .setExpirationTime('10m')
      .sign(privateKey);

  return {
    app,
    mongo,
    mongoContainer,
    redisContainer,
    grpcPort,
    token,
    close: async () => {
      await app.close();
      await Promise.all([mongoContainer.stop(), redisContainer.stop().catch(() => undefined)]);
    },
  };
}

/** A promise-based client for product.v1.ProductService, loaded from the same .proto file. */
export function grpcClient(port: number) {
  const def = protoLoader.loadSync(join(__dirname, '../../../../proto/product/v1/product.proto'), {
    keepCase: false,
    longs: Number,
    enums: String,
    defaults: true,
  });
  const pkg = grpc.loadPackageDefinition(def) as unknown as {
    product: { v1: { ProductService: new (addr: string, creds: grpc.ChannelCredentials) => grpc.Client } };
  };
  const client = new pkg.product.v1.ProductService(`127.0.0.1:${port}`, grpc.credentials.createInsecure()) as grpc.Client &
    Record<string, (req: unknown, cb: (err: grpc.ServiceError | null, res: unknown) => void) => void>;
  const call =
    <T = Record<string, unknown>>(method: string) =>
    (req: unknown): Promise<T> =>
      new Promise((resolve, reject) => client[method](req, (err, res) => (err ? reject(err) : resolve(res as T))));
  return {
    getBooks: call<{ books: { bookId: string; title: string; price: { amountMinor: number; currency: string }; available: number }[] }>('getBooks'),
    reserveStock: call<{ status: string; expiresAt: { seconds: number } }>('reserveStock'),
    commitStock: call<{ status: string }>('commitStock'),
    releaseStock: call<{ status: string }>('releaseStock'),
    close: () => client.close(),
  };
}

/** The error's status code and trailing metadata, for assertions. */
export function grpcFailure(e: unknown): { code: number; reason?: string; bookId?: string; available?: string } {
  const err = e as grpc.ServiceError;
  const get = (k: string) => (err.metadata?.get(k)[0] as string | undefined) ?? undefined;
  return { code: err.code, reason: get('error-reason'), bookId: get('book-id'), available: get('available') };
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = createServer();
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address() as { port: number };
      srv.close(() => resolve(port));
    });
    srv.on('error', reject);
  });
}
