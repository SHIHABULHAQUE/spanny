import { ValidationPipe, VersioningType } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AllExceptionsFilter, AppConfigService } from '@spanny/core';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module';
import { RedisIoAdapter } from './realtime/redis-io.adapter';

async function bootstrap() {
  // rawBody: Razorpay webhook HMAC must be computed over the exact request bytes.
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bufferLogs: true,
    rawBody: true,
  });
  const config = app.get(AppConfigService);

  app.useLogger(app.get(Logger));
  app.set('trust proxy', true); // behind Cloudflare + ALB
  app.use(helmet());
  app.enableCors({
    origin: config.get('CORS_ORIGINS').split(',').filter(Boolean),
    credentials: true,
  });

  // Routes: /v1/c/*, /v1/p/*, /v1/admin/*, /v1/public/*; /health and /webhooks are version-neutral.
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
  );
  app.useGlobalFilters(new AllExceptionsFilter());
  app.enableShutdownHooks();

  const ioAdapter = new RedisIoAdapter(app, config.get('REDIS_URL'));
  ioAdapter.connectToRedis();
  app.useWebSocketAdapter(ioAdapter);

  if (!config.isProd) {
    const doc = SwaggerModule.createDocument(
      app,
      new DocumentBuilder()
        .setTitle('Spanny API')
        .setDescription(
          'Login flow: POST /v1/auth/otp/send → POST /v1/auth/otp/verify → use accessToken as ' +
            '"Authorization: Bearer <token>". On 401 call /v1/auth/token/refresh once, then retry. ' +
            'Errors carry a machine-readable `code`. Click "Authorize" to try protected routes here.',
        )
        .setVersion('1')
        .addBearerAuth()
        .build(),
    );
    // UI at /docs, JSON at /docs-json (import that URL into Postman).
    SwaggerModule.setup('docs', app, doc, { swaggerOptions: { persistAuthorization: true } });
  }

  await app.listen(config.get('API_PORT'), '0.0.0.0');
}

void bootstrap();
