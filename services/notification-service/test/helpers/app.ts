import { Socket, connect as tcpConnect, createServer } from 'node:net';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { ConfirmChannel, connect } from 'amqplib';
import { SignJWT, importPKCS8 } from 'jose';
import { GenericContainer, StartedTestContainer, Wait } from 'testcontainers';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { BrokerService } from '../../src/broker/broker.service';
import { MongoService } from '../../src/mongo/mongo.service';
import { USER_ID } from './events';
import { writeTestKeys } from './keys';

// Same versions as docker-compose.yml.
const MONGO_IMAGE = 'mongo:9.0.9';
const RABBITMQ_IMAGE = 'rabbitmq:4.4.1-management-alpine';
const MAILPIT_IMAGE = 'axllent/mailpit:v1.35.1';

export interface Mail {
  ID: string;
  MessageID: string;
  Subject: string;
  From: { Name: string; Address: string };
  To: { Address: string }[];
}

export interface TestEnv {
  app: NestExpressApplication;
  mongo: MongoService;
  rabbit: StartedTestContainer;
  /** A publisher's channel, separate from the service's connection. */
  channel: ConfirmChannel;
  smtp: { up: () => void; down: () => void };
  mailsTo: (address: string) => Promise<Mail[]>;
  mailBody: (id: string) => Promise<{ HTML: string; Text: string }>;
  token: (role: 'admin' | 'customer', userId?: string) => Promise<string>;
  close: () => Promise<void>;
}

/** Real MongoDB, RabbitMQ and Mailpit (Testcontainers) and the whole app, with a 1 s retry delay. */
export async function startTestApp(): Promise<TestEnv> {
  const [mongoC, rabbit, mailpit] = await Promise.all([
    new GenericContainer(MONGO_IMAGE).withExposedPorts(27017).withWaitStrategy(Wait.forLogMessage(/Waiting for connections/)).start(),
    new GenericContainer(RABBITMQ_IMAGE).withExposedPorts(5672).withWaitStrategy(Wait.forLogMessage(/Server startup complete/)).start(),
    new GenericContainer(MAILPIT_IMAGE).withExposedPorts(1025, 8025).withWaitStrategy(Wait.forHttp('/readyz', 8025)).start(),
  ]);
  const smtp = await switchableProxy(mailpit.getHost(), mailpit.getMappedPort(1025));
  const rabbitUrl = `amqp://guest:guest@${rabbit.getHost()}:${rabbit.getMappedPort(5672)}`;

  const keys = await writeTestKeys();
  Object.assign(process.env, {
    NODE_ENV: 'test',
    LOG_LEVEL: 'silent',
    NOTIFICATION_DB_URL: `mongodb://${mongoC.getHost()}:${mongoC.getMappedPort(27017)}/notification_db`,
    RABBITMQ_URL: rabbitUrl,
    RETRY_DELAY_MS: '1000',
    SEND_LEASE_MS: '900',
    SMTP_HOST: '127.0.0.1',
    SMTP_PORT: String(smtp.port),
    SMTP_TIMEOUT_MS: '800',
    EMAIL_FROM: 'no-reply@bookshop.test',
    SHOP_URL: 'http://shop.test',
    JWT_PUBLIC_KEY_FILE: keys.publicFile,
  });

  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({ logger: false });
  configureApp(app);
  await app.init();
  await until(() => app.get(BrokerService).isConnected());

  const publisher = await connect(rabbitUrl);
  const channel = await publisher.createConfirmChannel();

  const api = `http://${mailpit.getHost()}:${mailpit.getMappedPort(8025)}/api/v1`;
  const privateKey = await importPKCS8(keys.privatePem, 'RS256');
  return {
    app,
    mongo: app.get(MongoService),
    rabbit,
    channel,
    smtp,
    mailsTo: async (address) =>
      ((await (await fetch(`${api}/search?query=${encodeURIComponent(`to:"${address}"`)}`)).json()) as { messages: Mail[] }).messages,
    mailBody: async (id) => (await (await fetch(`${api}/message/${id}`)).json()) as { HTML: string; Text: string },
    token: (role, userId = USER_ID) =>
      new SignJWT({ email: `${role}@bookshop.test`, name: role, role })
        .setProtectedHeader({ alg: 'RS256' })
        .setIssuer('bookshop-user-service')
        .setAudience('bookshop')
        .setSubject(userId)
        .setExpirationTime('10m')
        .sign(privateKey),
    close: async () => {
      await publisher.close().catch(() => undefined);
      await app.close();
      smtp.close();
      await Promise.all([mongoC.stop(), rabbit.stop(), mailpit.stop()]);
    },
  };
}

/** Polls until `check` returns something truthy, and returns it. */
export async function until<T>(check: () => T | Promise<T>, timeoutMs = 15_000): Promise<Exclude<T, false | null | undefined>> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await check();
    if (value) return value as Exclude<T, false | null | undefined>;
    if (Date.now() > deadline) throw new Error(`condition not met within ${timeoutMs} ms: ${check.toString()}`);
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

/** A TCP proxy in front of Mailpit. "Down" drops every connection, like a stopped server. */
async function switchableProxy(host: string, port: number) {
  let isUp = true;
  const server = createServer((client: Socket) => {
    client.on('error', () => undefined);
    if (!isUp) return void client.destroy();
    const upstream = tcpConnect(port, host);
    upstream.on('error', () => client.destroy());
    client.pipe(upstream).pipe(client);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    port: (server.address() as { port: number }).port,
    up: () => void (isUp = true),
    down: () => void (isUp = false),
    close: () => void server.close(),
  };
}
