import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { ForbiddenException, ValidationPipe, type INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import express, { type Request, type Response, type NextFunction } from 'express';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import type { Logger } from 'pino';
import { AppModule } from './app.module.js';
import type { AppConfig } from './platform/config.js';
import { FrameworkLogger } from './platform/logger.js';
import { SafeExceptionFilter, sendError, type CorrelatedRequest } from './platform/errors.js';

export function configureApplication(app: INestApplication, config: AppConfig, logger: Logger): void {
  app.setGlobalPrefix('api/v1');
  app.getHttpAdapter().getInstance().set('trust proxy', false);
  app.use((request: Request, response: Response, next: NextFunction) => {
    // Server-generated only: never log or reflect an attacker-controlled correlation ID.
    const requestId = randomUUID();
    (request as CorrelatedRequest).requestId = requestId;
    response.setHeader('X-Request-Id', requestId);
    response.setHeader('Cache-Control', 'no-store');
    const start = performance.now();
    response.once('finish', () => logger.info({ event: 'http_request', requestId, method: request.method, status: response.statusCode, durationMs: Math.round(performance.now() - start) }));
    next();
  });
  app.use(helmet({ strictTransportSecurity: config.NODE_ENV === 'production' ? undefined : false }));
  app.enableCors({
    origin(value: string | undefined, callback: (error: Error | null, allow?: boolean) => void) {
      if (!value || config.CORS_ORIGINS.includes(value)) callback(null, true);
      else callback(new ForbiddenException());
    },
    credentials: true,
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key', 'If-Match', 'X-CSRF-Token', 'X-Palito-Signature'],
    exposedHeaders: ['X-Request-Id'],
    maxAge: 600,
  });
  const isSyncProbe = (request: Request) =>
    request.method === 'GET' && request.path === '/api/v1/sync/revisions';
  // Background probes have a separate bounded budget so they cannot exhaust the
  // allowance for interactive actions from the same connection or proxy.
  app.use(rateLimit({
    windowMs: config.RATE_LIMIT_WINDOW_MS,
    limit: config.SYNC_RATE_LIMIT_MAX,
    standardHeaders: 'draft-8', legacyHeaders: false,
    skip: request => !isSyncProbe(request),
    handler: (request: Request, response: Response) => sendError(response, 429, (request as CorrelatedRequest).requestId),
  }));
  app.use(rateLimit({
    windowMs: config.RATE_LIMIT_WINDOW_MS,
    limit: config.RATE_LIMIT_MAX,
    standardHeaders: 'draft-8', legacyHeaders: false,
    // In-process limiter is appropriate for the single-instance M1 foundation.
    skip: (request: Request) => isSyncProbe(request) || (['GET', 'HEAD'].includes(request.method) && ['/api/v1/health/live', '/api/v1/health/ready'].includes(request.path)),
    handler: (request: Request, response: Response) => sendError(response, 429, (request as CorrelatedRequest).requestId),
  }));
  app.use(rateLimit({
    windowMs: 60000, limit: config.NODE_ENV==='test' ? 1000 : 20,
    standardHeaders:'draft-8',legacyHeaders:false,
    skip:(request:Request)=>!['/api/v1/recovery-requests','/api/v1/onboarding','/api/v1/onboarding/activate','/api/v1/sessions','/api/v1/staff/invitations/accept'].includes(request.path),
    handler:(request:Request,response:Response)=>sendError(response,429,(request as CorrelatedRequest).requestId),
  }));
  app.use(rateLimit({
    windowMs: 60000, limit: config.NODE_ENV === 'test' ? 1000 : 30,
    standardHeaders: 'draft-8', legacyHeaders: false,
    skip: (request: Request) => !(request.method === 'POST' && request.path === '/api/v1/ai/transcribe'),
    handler: (request: Request, response: Response) => sendError(response, 429, (request as CorrelatedRequest).requestId),
  }));
  app.use('/api/v1/files/:id/content',express.raw({type:['image/png','image/jpeg'],limit:1048576}));
  app.use(
    '/api/v1/farms/:id/photo',
    express.raw({
      type: ['image/png', 'image/jpeg', 'image/webp'],
      limit: 4194304,
    }),
  );
  app.use(
    '/api/v1/animals/:id/photo',
    express.raw({
      type: ['image/png', 'image/jpeg', 'image/webp'],
      limit: 4194304,
    }),
  );
  app.use(
    '/api/v1/ai/transcribe',
    express.raw({
      type: [
        'audio/webm',
        'audio/mp4',
        'audio/m4a',
        'audio/x-m4a',
        'audio/mpeg',
        'audio/mp3',
        'audio/ogg',
        'audio/wav',
        'audio/x-wav',
        'audio/wave',
        'audio/aac',
      ],
      limit: 2097152,
    }),
  );
  app.use(express.json({ limit: config.BODY_LIMIT_BYTES, strict: true }));
  app.useGlobalPipes(new ValidationPipe({
    whitelist: true, forbidNonWhitelisted: true, forbidUnknownValues: true,
    transform: true, transformOptions: { enableImplicitConversion: false },
    validationError: { target: false, value: false },
  }));
  app.useGlobalFilters(new SafeExceptionFilter(logger));
}

export function createOpenApi(app: INestApplication) {
  const options = new DocumentBuilder().setTitle('Palito API').setVersion('0.2.0')
    .setDescription('Identity, owner-scoped healthcare, durable notifications/outbox worker, and lending/ledger sandbox. Finance features remain explicitly gated to non-production sandbox configuration.')
    .addBearerAuth({ type: 'http', scheme: 'bearer', bearerFormat: 'Firebase ID token' }, 'firebase').build();
  return SwaggerModule.createDocument(app, options);
}

export async function createApplication(config: AppConfig, logger: Logger): Promise<INestApplication> {
  const app = await NestFactory.create(AppModule.register(config, logger), { bodyParser: false, logger: new FrameworkLogger(logger), abortOnError: false });
  configureApplication(app, config, logger);
  if (config.SWAGGER_ENABLED) {
    const document = createOpenApi(app);
    // Intentional development-only metadata route; rate limits/headers/CORS still apply.
    app.getHttpAdapter().get('/api/openapi.json', (_request: Request, response: Response) => response.json(document));
  }
  return app;
}
