import cookie from '@fastify/cookie';
import type {
  FastifyInstance,
  FastifyRequest,
  FastifyReply,
} from 'fastify';

import type { createAuthService } from './service.js';
import { parseProfilePatch, type createProfileRepository } from '../../database/profile-repository.js';
import type { createProfileDetailsRepository } from '../../database/profile-details-repository.js';
import { parseAcademicPatch, academicPatchSchema, academicResponseSchema } from '../../database/profile-details-contract.js';

import {
  AUTH_ATTEMPT_TTL_MS,
  SESSION_TTL_MS,
} from './session-store.js';

type AuthService = ReturnType<typeof createAuthService>;

interface AuthRoutesOptions {
  service?: AuthService;
  profiles?: ReturnType<typeof createProfileRepository>;
  details?: ReturnType<typeof createProfileDetailsRepository>;
  frontendOrigin: string;
}

const AUTH_PATH = '/api/v1/auth';

const ATTEMPT_COOKIE = 'masar_auth_attempt';
const SESSION_COOKIE = 'masar_auth_session';

const SUCCESS_REDIRECT = '/account/?auth=success';
const ERROR_REDIRECT = '/account/?auth=error';

const cookieOptions = {
  path: AUTH_PATH,
  httpOnly: true,
  sameSite: 'lax',
  secure: false,
} as const;

const emptyObject = {
  type: 'object',
  properties: {},
  additionalProperties: false,
} as const;

function httpError(statusCode: number): never {
  throw Object.assign(
    new Error('Authentication request failed'),
    { statusCode }
  );
}

function validIdentifier(
  value: string | undefined
): value is string {
  return typeof value === 'string' &&
    /^[a-f0-9]{64}$/.test(value);
}

function assertMutation(
  request: FastifyRequest,
  frontendOrigin: string
): void {
  if (
    request.headers.origin !== frontendOrigin ||
    request.headers['x-masar-auth'] !== '1'
  ) {
    httpError(403);
  }

  const contentType = request.headers['content-type'];

  if (
    typeof contentType !== 'string' ||
    !/^application\/json(?:\s*;|$)/i.test(contentType)
  ) {
    httpError(415);
  }
}

interface CallbackQuery {
  code?: string;
  error?: string;
  error_code?: string;
  error_description?: string;
  sb_flow_id?: string;
}

const callbackQuery = {
  type: 'object',
  additionalProperties: false,
  properties: {
    code: {
      type: 'string',
      minLength: 1,
      maxLength: 2048,
    },
    error: {
      type: 'string',
      maxLength: 128,
    },
    error_code: {
      type: 'string',
      maxLength: 128,
    },
    error_description: {
      type: 'string',
      maxLength: 2048,
    },
    sb_flow_id: {
      type: 'string',
      maxLength: 128,
    },
  },
} as const;

export async function authRoutes(
  app: FastifyInstance,
  options: AuthRoutesOptions
): Promise<void> {
  const { service, profiles, details, frontendOrigin } = options;

  await app.register(cookie);

  const mutationGuard = async (
    request: FastifyRequest
  ): Promise<void> => {
    assertMutation(request, frontendOrigin);
  };

  // Start Google OAuth.
  app.post(`${AUTH_PATH}/google/start`, {
    onRequest: mutationGuard,
    config: {
      rateLimit: {
        max: 10,
        timeWindow: '1 minute',
      },
    },
    schema: {
      tags: ['Authentication'],
      querystring: emptyObject,
      body: emptyObject,
    },
  }, async (request, reply) => {
    if (!service) httpError(503);

    const previous = request.cookies[ATTEMPT_COOKIE];

    if (validIdentifier(previous)) {
      service.cancelAttempt(previous);
    }

    try {
      const attempt = await service.begin();

      reply.setCookie(
        ATTEMPT_COOKIE,
        attempt.attemptId,
        {
          ...cookieOptions,
          maxAge: AUTH_ATTEMPT_TTL_MS / 1000,
        }
      );

      return {
        authorizationUrl: attempt.authorizationUrl,
      };
    } catch {
      reply.clearCookie(
        ATTEMPT_COOKIE,
        cookieOptions
      );

      httpError(503);
    }
  });

  // Receive the OAuth callback.
  app.get<{ Querystring: CallbackQuery }>(
    `${AUTH_PATH}/callback`,
    {
      config: {
        rateLimit: {
          max: 20,
          timeWindow: '1 minute',
        },
      },
      schema: {
        tags: ['Authentication'],
        querystring: callbackQuery,
      },
    },
    async (request, reply) => {
      reply.header('referrer-policy', 'no-referrer');

      const attemptId = request.cookies[ATTEMPT_COOKIE];

      reply.clearCookie(
        ATTEMPT_COOKIE,
        cookieOptions
      );

      const { code, error, error_code, error_description } =
        request.query;

      if (
        !service ||
        !validIdentifier(attemptId)
      ) {
        return reply.redirect(ERROR_REDIRECT, 303);
      }

      if (
        !code ||
        error !== undefined ||
        error_code !== undefined ||
        error_description !== undefined
      ) {
        service.cancelAttempt(attemptId);

        return reply.redirect(ERROR_REDIRECT, 303);
      }

      try {
        const result = await service.complete(
          attemptId,
          code
        );

        const previous = request.cookies[SESSION_COOKIE];

        if (
          validIdentifier(previous) &&
          previous !== result.sessionId
        ) {
          await service.logout(previous);
        }

        reply.setCookie(
          SESSION_COOKIE,
          result.sessionId,
          {
            ...cookieOptions,
            maxAge: SESSION_TTL_MS / 1000,
          }
        );

        return reply.redirect(
          SUCCESS_REDIRECT,
          303
        );
      } catch {
        return reply.redirect(
          ERROR_REDIRECT,
          303
        );
      }
    }
  );

  // Return the verified current session.
  app.get(`${AUTH_PATH}/session`, {
    schema: {
      tags: ['Authentication'],
      querystring: emptyObject,
    },
  }, async (request, reply) => {
    if (!service) {
      return { status: 'disabled' };
    }

    const sessionId = request.cookies[SESSION_COOKIE];

    if (!validIdentifier(sessionId)) {
      if (sessionId !== undefined) {
        reply.clearCookie(
          SESSION_COOKIE,
          cookieOptions
        );
      }

      return { status: 'guest' };
    }

    try {
      const identity = await service.readSession(
        sessionId
      );

      if (!identity) {
        reply.clearCookie(
          SESSION_COOKIE,
          cookieOptions
        );

        return { status: 'guest' };
      }

      return {
        status: 'authenticated',
        user: {
          id: identity.id,
          email: identity.email,
        },
      };
    } catch {
      // Provider outages must not be treated as guest mode.
      httpError(503);
    }
  });

  // End the current application session.
  app.post(`${AUTH_PATH}/logout`, {
    onRequest: mutationGuard,
    schema: {
      tags: ['Authentication'],
      querystring: emptyObject,
      body: emptyObject,
    },
  }, async (request, reply) => {
    const attemptId = request.cookies[ATTEMPT_COOKIE];
    const sessionId = request.cookies[SESSION_COOKIE];

    reply.clearCookie(
      ATTEMPT_COOKIE,
      cookieOptions
    );

    reply.clearCookie(
      SESSION_COOKIE,
      cookieOptions
    );

    if (!service) {
      return {
        status: 'disabled',
        revocation: 'not_applicable',
      };
    }

    if (validIdentifier(attemptId)) {
      service.cancelAttempt(attemptId);
    }

    const revocation = validIdentifier(sessionId)
      ? await service.logout(sessionId)
      : 'not_applicable';

    return {
      status: 'guest',
      revocation,
    };
  });

  // Student profile endpoints.

  const profileResponse = {
    type: 'object',
    additionalProperties: false,
    required: ['profile'],
    properties: {
      profile: {
        type: 'object',
        additionalProperties: false,
        required: [
          'userId',
          'displayName',
          'locale',
          'role',
          'createdAt',
          'updatedAt',
        ],
        properties: {
          userId: { type: 'string' },
          displayName: { type: 'string', maxLength: 80 },
          locale: { type: 'string', enum: ['ar', 'en'] },
          role: { type: 'string', const: 'student' },
          createdAt: { type: 'string' },
          updatedAt: { type: 'string' },
        },
      },
    },
  } as const;

  async function requireProfileIdentity(
    request: FastifyRequest,
    reply: FastifyReply
  ) {
    if (!service) httpError(503);

    const sessionId = request.cookies[SESSION_COOKIE];

    if (!validIdentifier(sessionId)) {
      if (sessionId !== undefined) {
        reply.clearCookie(
          SESSION_COOKIE,
          cookieOptions
        );
      }

      httpError(401);
    }

    let identity;

    try {
      identity = await service.readSession(sessionId);
    } catch {
      httpError(503);
    }

    if (!identity) {
      reply.clearCookie(
        SESSION_COOKIE,
        cookieOptions
      );

      httpError(401);
    }

    return identity;
  }

  app.get(AUTH_PATH + '/profile', {
    schema: {
      tags: ['Authentication'],
      querystring: emptyObject,
      response: {
        200: profileResponse,
      },
    },
  }, async (request, reply) => {
    const identity = await requireProfileIdentity(
      request,
      reply
    );

    if (!profiles) httpError(503);

    try {
      const profile = await profiles.readOrCreate(
        identity.id
      );

      return { profile };
    } catch {
      httpError(503);
    }
  });

  app.patch(AUTH_PATH + '/profile', {
    onRequest: mutationGuard,
    schema: {
      tags: ['Authentication'],
      querystring: emptyObject,
      body: {
        type: 'object',
        additionalProperties: false,
        minProperties: 1,
        properties: {
          displayName: {
            type: 'string',
            maxLength: 80,
          },
          locale: {
            type: 'string',
            enum: ['ar', 'en'],
          },
        },
      },
      response: {
        200: profileResponse,
      },
    },
  }, async (request, reply) => {
    const identity = await requireProfileIdentity(
      request,
      reply
    );

    if (!profiles) httpError(503);

    let patch;

    try {
      patch = parseProfilePatch(request.body);
    } catch {
      httpError(400);
    }

    try {
      const profile = await profiles.update(
        identity.id,
        patch
      );

      return { profile };
    } catch {
      httpError(503);
    }
  });

  // Separate academic contract; existing profile clients remain unchanged.
  app.get(AUTH_PATH + '/profile/details', {
    schema: { tags: ['Authentication'], querystring: emptyObject,
      response: { 200: academicResponseSchema } },
  }, async (request, reply) => {
    const identity = await requireProfileIdentity(request, reply);
    if (!details) httpError(503);
    try {
      return { details: await details.readOrCreate(identity.id) };
    } catch { httpError(503); }
  });

  app.patch(AUTH_PATH + '/profile/details', {
    onRequest: mutationGuard,
    bodyLimit: 8192,
    schema: { tags: ['Authentication'], querystring: emptyObject,
      body: academicPatchSchema, response: { 200: academicResponseSchema } },
  }, async (request, reply) => {
    const identity = await requireProfileIdentity(request, reply);
    if (!details) httpError(503);
    let patch;
    try { patch = parseAcademicPatch(request.body); }
    catch { httpError(400); }
    try {
      return { details: await details.update(identity.id, patch) };
    } catch { httpError(503); }
  });

}
