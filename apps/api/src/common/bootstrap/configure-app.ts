import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { HttpExceptionFilter } from '../filters/http-exception.filter.js';

/**
 * Applies shared HTTP security, prefix, validation, and error handling settings
 * to both the production server and integration/e2e test applications.
 */
export function configureApp(app: NestExpressApplication): void {
  const config = app.get(ConfigService);

  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.enableShutdownHooks();

  app.use(
    helmet({
      frameguard: { action: 'deny' },
      referrerPolicy: { policy: 'no-referrer' },
    }),
  );

  app.setGlobalPrefix('api/v1');

  const frontendUrl = config.get<string>('FRONTEND_URL') ?? '';
  const origins = frontendUrl
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.enableCors({
    origin: origins,
    credentials: true,
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: {
        enableImplicitConversion: true,
      },
    }),
  );

  app.useGlobalFilters(new HttpExceptionFilter());
}
