import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';
import { ValidationPipe, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { WsAdapter } from '@nestjs/platform-ws';
import fastifyCookie from '@fastify/cookie';
import fastifyCors from '@fastify/cors';
import fastifyHelmet from '@fastify/helmet';
import fastifyMultipart from '@fastify/multipart';
import * as path from 'path';
import * as fs from 'fs';
import { AppModule } from './app.module';
import { R2StorageService } from './modules/storage/r2-storage.service';

async function bootstrap() {
  const logger = new Logger('Bootstrap');

  const uploadsDir = path.resolve(process.cwd(), 'backend', 'uploads', 'documents');
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }
  const avatarsDir = path.resolve(process.cwd(), 'backend', 'uploads', 'avatars');
  if (!fs.existsSync(avatarsDir)) {
    fs.mkdirSync(avatarsDir, { recursive: true });
  }

  const fastifyAdapter = new FastifyAdapter({
    logger: false,
    trustProxy: true,
  });

  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule,
    fastifyAdapter,
  );

  // Register Multipart File Uploads
  await app.register(fastifyMultipart as any, {
    limits: {
      fileSize: 50 * 1024 * 1024,
    },
  });

  // Register Cloudflare R2 (with local fallback) stream route for /uploads/*
  const r2Storage = app.get(R2StorageService);
  const fastify = app.getHttpAdapter().getInstance();
  fastify.get('/uploads/*', async (request: any, reply: any) => {
    const rawPath = request.params?.['*'] || '';
    const obj = await r2Storage.getObjectStream(rawPath);
    if (!obj) {
      return reply.code(404).send({ statusCode: 404, message: 'ფაილი ვერ მოიძებნა' });
    }
    reply.header('Content-Type', obj.contentType || 'application/octet-stream');
    if (typeof obj.contentLength === 'number') {
      reply.header('Content-Length', String(obj.contentLength));
    }
    reply.header('Cache-Control', 'public, max-age=31536000, immutable');
    reply.header('Cross-Origin-Resource-Policy', 'cross-origin');
    return reply.send(obj.stream);
  });

  const configService = app.get(ConfigService);
  const port = configService.get<number>('PORT', 4000);
  const rawCorsOrigin = configService.get<string>('CORS_ORIGIN', 'http://localhost:3000');
  const allowedOrigins = rawCorsOrigin
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  const cookieSecret = configService.get<string>(
    'COOKIE_SECRET',
    'debitinfo-fastify-cookie-secure-secret-32-bytes',
  );

  // Register Security Headers (allow cross-origin media rendering for /uploads/*)
  await app.register(fastifyHelmet as any, {
    contentSecurityPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  });

  // Register Cookie Parser
  await app.register(fastifyCookie as any, {
    secret: cookieSecret,
  });

  // Register CORS
  await app.register(fastifyCors as any, {
    origin: (origin: string | undefined, cb: (err: Error | null, allow: boolean) => void) => {
      // allow requests with no origin (like mobile apps, curl, or server-to-server)
      if (!origin) return cb(null, true);
      const isAllowed =
        allowedOrigins.includes(origin) ||
        origin.includes('localhost') ||
        origin.includes('127.0.0.1') ||
        origin.endsWith('.vercel.app') ||
        origin.endsWith('debitinfo.ge');
      if (isAllowed) {
        cb(null, true);
      } else {
        cb(null, false);
      }
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Accept'],
  });

  // Global Validation
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: false,
      transformOptions: {
        enableImplicitConversion: true,
      },
    }),
  );

  app.useWebSocketAdapter(new WsAdapter(app));

  await app.listen(port, '0.0.0.0');
  logger.log(`🚀 Debitinfo Backend (NestJS + Fastify) is running on: http://localhost:${port}`);
  logger.log(`🔒 RS.GE Mode: ${configService.get('RSGE_SANDBOX_MODE') === 'true' ? 'SANDBOX / MOCK ADAPTER' : 'LIVE PRODUCTION'}`);
}

bootstrap();
