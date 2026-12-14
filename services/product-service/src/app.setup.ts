import { join } from 'node:path';
import { INestApplication } from '@nestjs/common';
import { GrpcOptions, Transport } from '@nestjs/microservices';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, OpenAPIObject, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { requestIdFor } from './common/logging/logging.module';
import { ProblemFilter } from './common/problem/problem.filter';
import { FieldErrorDto, ProblemDto } from './common/problem/problem.docs';
import { createValidationPipe } from './common/problem/validation';
import { AppConfig } from './config/config';
import { protobufPackage } from './generated/proto/product/v1/product';

/** Everything main.ts and the integration tests must configure identically. */
export function configureApp(app: NestExpressApplication): void {
  // Kong / ingress sit in front of us on a private network: trust their X-Forwarded-For.
  app.set('trust proxy', 'loopback, uniquelocal');
  app.disable('x-powered-by');
  app.use((req: Parameters<typeof requestIdFor>[0], res: Parameters<typeof requestIdFor>[1], next: () => void) => {
    requestIdFor(req, res);
    next();
  });
  app.use(helmet());
  app.useBodyParser('json', { limit: '100kb' });
  app.useGlobalPipes(createValidationPipe());
  app.useGlobalFilters(new ProblemFilter());
  app.enableShutdownHooks();
}

/**
 * gRPC server options (`product.v1.ProductService` on GRPC_PORT). The .proto file is loaded at
 * runtime by @grpc/proto-loader; the committed ts-proto stubs only give TypeScript types.
 * Field names become camelCase (`book_ids` -> `bookIds`) and int64 become JS numbers.
 */
export function grpcOptions(config: AppConfig): GrpcOptions {
  return {
    transport: Transport.GRPC,
    options: {
      package: protobufPackage,
      protoPath: join(config.grpc.protoDir, 'product/v1/product.proto'),
      url: `0.0.0.0:${config.grpc.port}`,
      loader: { keepCase: false, longs: Number, enums: Number, defaults: true, oneofs: true, includeDirs: [config.grpc.protoDir] },
    },
  };
}

export function buildOpenApi(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setOpenAPIVersion('3.1.0')
    .setTitle('BookShop Product Service API')
    .setVersion('0.3.0')
    .setDescription(
      [
        'Generated from the NestJS code (`pnpm openapi:export`). The Phase 1 design-first version is at tag `v0.1.0-design`.',
        '',
        '- Owns `product_db` (MongoDB) and uses Redis as a cache (`GET /books/{id}`, the first search pages, category counts).',
        '- Order Service talks to this service over **gRPC** (`proto/product/v1/product.proto`) for prices and stock reservations; those calls are not part of this REST API.',
        '- Prices are `{ amountMinor, currency }` in **whole Iranian rials** (`IRR` only).',
        '- Book data comes from Open Library (English titles and authors). Category `name` is Persian, `slug` is English.',
        '- Every error is RFC 9457 `application/problem+json`; slugs and field codes are listed in docs/api/README.md.',
        '- Send `X-Request-ID` to correlate logs; it is generated when missing and echoed in the response.',
      ].join('\n'),
    )
    .addServer('http://localhost:8000/api', 'Through the Kong gateway (Phase 7 on)')
    .addServer('http://localhost:4002', 'Direct to the service (local development)')
    .addBearerAuth({ type: 'http', scheme: 'bearer', bearerFormat: 'JWT' })
    .addTag('books', 'Browse and search the catalog (public).')
    .addTag('categories', 'Book categories (public).')
    .addTag('admin', 'Catalog management (role `admin`).')
    .addTag('ops', 'Health and metrics. Not routed through the gateway.')
    .build();
  const doc = SwaggerModule.createDocument(app, config, { extraModels: [ProblemDto, FieldErrorDto] });
  // `identifier` is OpenAPI 3.1; @nestjs/swagger's types only know 3.0's `url`.
  doc.info.license = { name: 'Proprietary (university coursework)', identifier: 'LicenseRef-BookShop-Coursework' } as typeof doc.info.license;
  // Public routes (no @ApiBearerAuth) get an explicit `security: []`, as in the design spec.
  for (const item of Object.values(doc.paths)) {
    for (const op of Object.values(item)) {
      if (op && typeof op === 'object' && 'responses' in op && !op.security) op.security = [];
    }
  }
  return doc;
}
