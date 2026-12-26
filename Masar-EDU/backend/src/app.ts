import Fastify, { LogController } from 'fastify';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import swaggerUI from '@fastify/swagger-ui';
import { randomUUID } from 'node:crypto';
import type { Config } from './config/env.js';
import type { DatabaseHealth } from './database/health.js';
import { registerErrors } from './errors/handler.js';
import { systemRoutes, VERSION } from './modules/system/routes.js';
import { authRoutes } from './modules/auth/routes.js';
import type { createAuthService } from './modules/auth/service.js';
import type { createProfileRepository } from './database/profile-repository.js';
import type { createProfileDetailsRepository } from './database/profile-details-repository.js';
import type { createLearningProgressRepository } from './database/learning-progress-repository.js';
export async function createApp(config: Readonly<Config>, options: { isReady?: () => boolean; database?: DatabaseHealth; auth?: ReturnType<typeof createAuthService>; profiles?: ReturnType<typeof createProfileRepository>; details?: ReturnType<typeof createProfileDetailsRepository>; learningProgress?: ReturnType<typeof createLearningProgressRepository> } = {}) {
  let ready = false;
  const app = Fastify({
    logger: config.logLevel === 'silent' ? false : { level: config.logLevel, redact: ['req.headers.authorization', 'req.headers.cookie', 'req.headers["x-masar-expected-user"]', 'res.headers["set-cookie"]'] },
   logController: new LogController({
  disableRequestLogging: true,
}),
    genReqId: () => randomUUID(), requestIdHeader: false,
    trustProxy: false, bodyLimit: 65536, requestTimeout: 10000, connectionTimeout: 15000,
    ajv: { customOptions: { removeAdditional: false, coerceTypes: false } },
  });
  app.addHook('onReady', async () => { ready = true; options.database?.start(); });
  app.addHook('preClose', async () => { ready = false; options.auth?.close(); });
  app.addHook('onClose', async () => { await options.database?.close(); });
  registerErrors(app);
  app.addHook('onRequest', async (request, reply) => {
    reply.header('x-request-id', request.id).header('cache-control', 'no-store');
    // Allow only direct loopback access or the fixed Docker published port; no CORS.
    const host = request.headers.host;
    const allowedHosts = new Set([`127.0.0.1:${config.port}`, `localhost:${config.port}`]);
    if (!host || !allowedHosts.has(host) || (request.headers.origin && request.headers.origin !== config.frontendOrigin && request.headers.origin !== `http://${host}`)) {
      return reply.code(403).send({ error: { code: 'FORBIDDEN', message: 'Access denied', requestId: request.id } });
    }
  });
  app.addHook('onResponse', async (request, reply) => {
    // Log route template rather than raw URL, headers, query or body.
    request.log.info({ method: request.method, route: request.routeOptions.url ?? 'unmatched', statusCode: reply.statusCode, durationMs: Math.round(reply.elapsedTime) }, 'Request completed');
  });
  await app.register(helmet, { strictTransportSecurity: false, contentSecurityPolicy: false });
  // Swagger UI provides its own CSP; all other routes return JSON only.
  app.addHook('onSend', async (request, reply, payload) => {
    if (!request.url.startsWith('/docs')) reply.header('content-security-policy', "default-src 'none'; frame-ancestors 'none'");
    return payload;
  });
  await app.register(rateLimit, { max: config.rateLimitMax, timeWindow: '1 minute' });
  if (config.docs) {
    await app.register(swagger, { openapi: { info: { title: 'Masar EDU API', version: VERSION }, tags: [{ name: 'Health' }, { name: 'System' }, { name: 'Authentication' }] } });
    await app.register(swaggerUI, { routePrefix: '/docs', staticCSP: true, uiConfig: { docExpansion: 'list', deepLinking: false } });
  }
  await app.register(systemRoutes, { isReady: () => ready && (options.isReady?.() ?? true), databaseStatus: () => options.database?.status() ?? 'disabled', authenticationEnabled: !!options.auth, learningProgressConfigured: !!options.learningProgress });
  await app.register(authRoutes, {
    frontendOrigin: config.frontendOrigin,
    ...(options.auth ? { service: options.auth } : {}),
    ...(options.profiles ? { profiles: options.profiles } : {}),
    ...(options.details ? { details: options.details } : {}),
    ...(options.learningProgress ? { learningProgress: options.learningProgress } : {}),
  });
  return app;
}
