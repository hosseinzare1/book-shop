import { INestApplication } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, OpenAPIObject, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { requestIdFor } from './common/logging/logging.module';
import { ProblemFilter } from './common/problem/problem.filter';
import { FieldErrorDto, ProblemDto } from './common/problem/problem.docs';
import { createValidationPipe } from './common/problem/validation';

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

export function buildOpenApi(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setOpenAPIVersion('3.1.0')
    .setTitle('BookShop Notification Service API')
    .setVersion('0.6.0')
    .setDescription(
      [
        'Generated from the NestJS code (`pnpm openapi:export`). The Phase 1 design-first version is at tag `v0.1.0-design`.',
        '',
        '- Owns `notification_db` (MongoDB). It has **no** endpoint that sends messages on request: it reacts to RabbitMQ events (`docs/api/asyncapi.yaml`) and sends emails (SMTP: Mailpit locally) and SMS (mock provider).',
        '- Emails and SMS are written in **Persian** (RTL HTML emails, Jalali dates in Tehran time, prices in Toman).',
        '- One record per event and channel: `(eventId, channel)` is unique, so a duplicate event is not sent again.',
        '- Records are deleted automatically after 90 days.',
        '- Every error is RFC 9457 `application/problem+json`; slugs and field codes are listed in docs/api/README.md.',
        '- Send `X-Request-ID` to correlate logs; it is generated when missing and echoed in the response.',
        '',
        '| Event | Template | Email | SMS (if a phone is known) |',
        '|---|---|---|---|',
        '| `user.registered` | `welcome` | yes | no |',
        '| `order.confirmed` | `order-confirmed` | yes | yes |',
        '| `order.payment_failed` | `order-payment-failed` | yes | no |',
        '| `order.shipped` | `order-shipped` | yes | yes |',
        '| `order.delivered` | `order-delivered` | yes | no |',
        '| `order.cancelled` | `order-cancelled` | yes | no |',
      ].join('\n'),
    )
    .addServer('http://localhost:8000/api', 'Through the Kong gateway (Phase 7 on)')
    .addServer('http://localhost:4005', 'Direct to the service (local development)')
    .addBearerAuth({ type: 'http', scheme: 'bearer', bearerFormat: 'JWT' })
    .addTag('notifications', "The signed-in user's notification history.")
    .addTag('admin', 'Notification log and resend (role `admin`).')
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
