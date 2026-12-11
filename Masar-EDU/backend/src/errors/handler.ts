import type { FastifyInstance } from 'fastify';
export function registerErrors(app: FastifyInstance): void {
  app.setNotFoundHandler((request, reply) => reply.code(404).send({ error: { code: 'NOT_FOUND', message: 'Resource not found', requestId: request.id } }));
  app.setErrorHandler((error, request, reply) => {
    const candidate = error as { statusCode?: number; validation?: unknown; code?: string };
    const status = candidate.validation ? 400 : [400, 401, 403, 404, 405, 409, 413, 415, 429, 503].includes(candidate.statusCode ?? 0) ? candidate.statusCode! : 500;
    const messages: Record<number, [string, string]> = {
      400: ['VALIDATION_ERROR', 'Invalid request data'], 401: ['UNAUTHORIZED', 'Authentication required'],
      403: ['FORBIDDEN', 'Access denied'], 404: ['NOT_FOUND', 'Resource not found'],
      405: ['METHOD_NOT_ALLOWED', 'Method not allowed'], 409: ['CONFLICT', 'Resource conflict'],
      413: ['PAYLOAD_TOO_LARGE', 'Request is too large'], 415: ['UNSUPPORTED_MEDIA_TYPE', 'Unsupported media type'],
      429: ['RATE_LIMITED', 'Too many requests'], 500: ['INTERNAL_ERROR', 'Internal server error'],
      503: ['UNAVAILABLE', 'Service unavailable'],
    };
    const [code, message] = messages[status]!;
    if (status >= 500) request.log.error({ errorCode: code }, 'Request failed');
    return reply.code(status).send({ error: { code, message, requestId: request.id } });
  });
}
