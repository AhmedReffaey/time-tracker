import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import Fastify, { type FastifyInstance } from 'fastify';
import {
  jsonSchemaTransform,
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import type { Env } from './config/env.js';
import { toErrorBody } from './lib/errors.js';
import { createSupabaseFactory, type SupabaseFactory } from './lib/supabase.js';
import authRoutes from './modules/auth/auth.routes.js';
import breakRuleRoutes from './modules/break-rules/break-rules.routes.js';
import breakRoutes from './modules/breaks/breaks.routes.js';
import employeeRoutes from './modules/employees/employees.routes.js';
import reportRoutes from './modules/reports/reports.routes.js';
import shiftRoutes from './modules/shifts/shifts.routes.js';
import timeEntryRoutes from './modules/time-entries/time-entries.routes.js';
import authPlugin from './plugins/auth.js';
import contextPlugin from './plugins/context.js';
import errorHandler from './plugins/error-handler.js';

export interface BuildOptions {
  env: Env;
  /** Injected in tests */
  supabase?: SupabaseFactory;
}

export async function buildApp({ env, supabase }: BuildOptions): Promise<FastifyInstance> {
  const app = Fastify({
    logger:
      env.NODE_ENV === 'test'
        ? false
        : {
            level: env.LOG_LEVEL,
            redact: ['req.headers.authorization', 'req.headers.cookie'],
            ...(env.NODE_ENV === 'development'
              ? { transport: { target: 'pino-pretty', options: { translateTime: 'HH:MM:ss', ignore: 'pid,hostname' } } }
              : {}),
          },
    trustProxy: env.TRUST_PROXY,
    bodyLimit: 1024 * 1024,
  }).withTypeProvider<ZodTypeProvider>();

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  await app.register(errorHandler);
  await app.register(contextPlugin, { env, supabase: supabase ?? createSupabaseFactory(env) });
  await app.register(helmet, { contentSecurityPolicy: false });
  await app.register(cors, {
    origin: env.CORS_ORIGINS,
    credentials: false,
    methods: ['GET', 'POST', 'PATCH', 'OPTIONS'],
    exposedHeaders: ['Content-Disposition', 'X-Export-Url'],
  });
  await app.register(rateLimit, {
    max: env.RATE_LIMIT_MAX,
    timeWindow: '1 minute',
    errorResponseBuilder: (_request, context) => ({
      ...toErrorBody(429, `Too many requests — try again in ${Math.ceil(context.ttl / 1000)} s`),
    }),
  });
  await app.register(multipart, { limits: { fileSize: 2 * 1024 * 1024, files: 1, fields: 5 } });

  if (env.ENABLE_DOCS) {
    await app.register(swagger, {
      openapi: {
        info: { title: 'Time Tracker API', version: '1.0.0', description: 'Mobile time clock · REST API · Admin dashboard' },
        components: { securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } } },
      },
      transform: jsonSchemaTransform,
    });
    await app.register(swaggerUi, { routePrefix: '/docs' });
  }

  await app.register(authPlugin);

  app.get('/health', { schema: { hide: true } }, async () => ({ status: 'ok', time: new Date().toISOString() }));

  await app.register(authRoutes, { prefix: '/auth' });
  await app.register(shiftRoutes, { prefix: '/shifts' });
  await app.register(timeEntryRoutes, { prefix: '/time-entries' });
  await app.register(breakRoutes, { prefix: '/breaks' });
  await app.register(reportRoutes, { prefix: '/reports' });
  await app.register(employeeRoutes, { prefix: '/employees' });
  await app.register(breakRuleRoutes, { prefix: '/break-rules' });

  return app;
}
