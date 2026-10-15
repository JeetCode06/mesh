import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Logger } from 'nestjs-pino';
import { IoAdapter } from '@nestjs/platform-socket.io';
import { AppModule } from './app.module';
import { UploadService } from './upload/upload.service';
import { TransformInterceptor } from './common/interceptors/transform.interceptor';
import { MeshExceptionFilter } from './common/filters/mesh-exception.filter';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import * as Sentry from '@sentry/node';
import { join } from 'path';
import * as express from 'express';

async function bootstrap(): Promise<void> {
  if (process.env.SENTRY_DSN) {
    Sentry.init({
      dsn: process.env.SENTRY_DSN,
      environment: process.env.NODE_ENV ?? 'development',
      tracesSampleRate: process.env.NODE_ENV === 'production' ? 0.2 : 0,
    });
  }

  const app = await NestFactory.create(AppModule, {
    bodyParser: false,
    bufferLogs: true,
  });

  // limit request payload size to prevent DoS attacks
  // 10 MB limit for JSON/form data, 50 MB for file uploads
  app.use(
    express.json({
      limit: '10mb',
      // Razorpay signs the exact bytes it sends, so keep them for the webhook.
      verify: (req: express.Request & { rawBody?: Buffer }, _res, buf) => {
        if (req.originalUrl.endsWith('/payments/razorpay/webhook')) {
          req.rawBody = buf;
        }
      },
    }),
  );
  app.use(express.urlencoded({ limit: '10mb', extended: true }));

  app.useLogger(app.get(Logger));

  app.useWebSocketAdapter(new IoAdapter(app));

  app.enableShutdownHooks();

  // Trust proxy for req.ip to reflect client address (fixes audit logs, rate limits)
  const httpAdapter = app.getHttpAdapter();
  if (httpAdapter && typeof (httpAdapter as any).set === 'function') {
    (httpAdapter as any).set(
      'trust proxy',
      'loopback,linklocal,uniquelocal,127.0.0.1,::1',
    );
  }

  const storageOrigin = app.get(UploadService).publicOrigin;

  app.use(
    helmet({
      hsts: {
        maxAge: 31_536_000,
        includeSubDomains: true,
        preload: true,
      },
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          imgSrc: ["'self'", 'data:', storageOrigin],
          objectSrc: ["'none'"],
          connectSrc: ["'self'", 'wss:', 'ws:'],
        },
      },
    }),
  );

  app.setGlobalPrefix('api/v1');

  // prevent wildcard CORS origin in production
  // Default to safe localhost origins instead of permissive wildcard
  const rawOrigins = process.env.ALLOWED_ORIGINS;
  const allowedOrigins: string[] = rawOrigins
    ? rawOrigins
        .split(',')
        .map((o) => o.trim())
        .filter(Boolean)
    : ['http://localhost:3001', 'http://localhost:3000'];

  app.enableCors({
    origin: allowedOrigins,
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',
    credentials: true,
  });

  // Cookie parser middleware for refresh-token-in-cookie auth strategy
  app.use(cookieParser());

  // Serve static files for PWA (manifest, service worker, icons)
  app.use(express.static(join(__dirname, '..', 'public')));

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: false,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  // 0.2 + 0.5: structured error codes + JSON 404 handler
  app.useGlobalFilters(new MeshExceptionFilter());

  app.useGlobalInterceptors(new TransformInterceptor());

  if (process.env.NODE_ENV !== 'production') {
    const config = new DocumentBuilder()
      .setTitle('Mesh API')
      .setDescription(
        'The Mesh API. Club developers: see the "public API" section and docs/api.md.',
      )
      .setVersion('1.0')
      .addBearerAuth()
      .addApiKey(
        { type: 'apiKey', in: 'header', name: 'X-Api-Key' },
        'club-key',
      )
      .build();
    const document = SwaggerModule.createDocument(app, config);
    SwaggerModule.setup('docs', app, document);
  }

  const port = process.env.PORT ?? 3000;
  await app.listen(port);

  const logger = app.get(Logger);
  logger.log(
    `Mesh API running on http://localhost:${port}/api/v1`,
    'Bootstrap',
  );
  if (process.env.NODE_ENV !== 'production') {
    logger.log(`Swagger docs: http://localhost:${port}/docs`, 'Bootstrap');
    logger.log(`Polls WS gateway: ws://localhost:${port}/polls`, 'Bootstrap');
  }
}

bootstrap().catch((err: unknown) => {
  if (process.env.SENTRY_DSN) Sentry.captureException(err);
  console.error('Bootstrap failed:', err);
  process.exit(1);
});
