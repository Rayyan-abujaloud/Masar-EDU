import type { FastifyInstance } from 'fastify';
import { liveSchema, readinessSchema, versionSchema, statusSchema, capabilitiesSchema, routeSchema } from '../../schemas/system.js';
export const VERSION = '2.15.0';
export async function systemRoutes(app: FastifyInstance, options: { isReady: () => boolean }): Promise<void> {
  const started = process.hrtime.bigint();
  app.get('/health/live', { schema: routeSchema('Health', 'Process liveness', { 200: liveSchema }), config: { rateLimit: false } }, async () => ({ status: 'ok' }));
  app.get('/health/ready', { schema: routeSchema('Health', 'Application readiness', { 200: readinessSchema, 503: readinessSchema }), config: { rateLimit: false } }, async (_request, reply) => {
    const ready = options.isReady();
    return reply.code(ready ? 200 : 503).send({ status: ready ? 'ready' : 'not_ready', checks: { configuration: 'ok', application: ready ? 'ok' : 'unavailable' } });
  });
  app.get('/api/v1/system/status', { schema: routeSchema('System', 'Backend status', { 200: statusSchema }) }, async () => ({ status: 'ok', apiVersion: 'v1', uptimeSeconds: Number((process.hrtime.bigint() - started) / 1000000000n) }));
  app.get('/api/v1/system/version', { schema: routeSchema('System', 'Application and API version', { 200: versionSchema }) }, async () => ({ application: 'Masar EDU', version: VERSION, apiVersion: 'v1' }));
  app.get('/api/v1/system/capabilities', { schema: routeSchema('System', 'Implemented capabilities only', { 200: capabilitiesSchema }) }, async () => ({ backend: true, database: false, authentication: false, cloudSync: false, remoteExecution: false }));
}
