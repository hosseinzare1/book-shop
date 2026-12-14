import 'reflect-metadata';
import { Logger as NestLogger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { SwaggerModule } from '@nestjs/swagger';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module';
import { buildOpenApi, configureApp, grpcOptions } from './app.setup';
import { APP_CONFIG, AppConfig } from './config/config';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bufferLogs: true });
  app.useLogger(app.get(Logger));
  configureApp(app);

  const config = app.get<AppConfig>(APP_CONFIG);
  if (config.swaggerEnabled) SwaggerModule.setup('docs', app, buildOpenApi(app));

  // Hybrid app: REST (HTTP) and gRPC in one process, sharing the providers.
  app.connectMicroservice(grpcOptions(config));
  await app.startAllMicroservices();
  await app.listen(config.port, '0.0.0.0');
  new NestLogger('Bootstrap').log({ port: config.port, grpcPort: config.grpc.port }, 'product-service listening');
}

bootstrap().catch((err: Error) => {
  // The logger may not exist yet (e.g. invalid config): plain JSON on stderr.
  console.error(JSON.stringify({ time: new Date().toISOString(), level: 'fatal', service: 'product-service', msg: err.message }));
  process.exit(1);
});
