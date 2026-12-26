'use strict';

const http = require('node:http');
const { randomUUID } = require('node:crypto');
const { academicContract, learningContract } = require('./dist/auth-client.js');

const ORIGIN = 'http://127.0.0.1:5500';
const PREFIX = '/api/v1/auth';
const DETAILS = PREFIX + '/profile/details';
const LEARNING = PREFIX + '/learning/progress';
const EXPECTED_USER = 'x-masar-expected-user';

const ATTEMPT = 'masar_auth_attempt';
const SESSION = 'masar_auth_session';

const ROUTES = new Map([
  [`${PREFIX}/google/start`, 'POST'],
  [`${PREFIX}/callback`, 'GET'],
  [`${PREFIX}/session`, 'GET'],
  [`${PREFIX}/logout`, 'POST'],
  [`${PREFIX}/profile`, ['GET', 'PATCH']],
  [DETAILS, ['GET', 'PATCH']],
  [LEARNING, ['GET', 'PATCH']],
]);

const CALLBACK_KEYS = new Map([
  ['code', 2048],
  ['error', 128],
  ['error_code', 128],
  ['error_description', 2048],
  ['sb_flow_id', 128],
]);

const REDIRECTS = new Set([
  '/account/?auth=success',
  '/account/?auth=error',
]);

const ERRORS = new Map([
  [400, ['VALIDATION_ERROR', 'Invalid request']],
  [401, ['UNAUTHORIZED', 'Authentication required']],
  [403, ['FORBIDDEN', 'Access denied']],
  [404, ['NOT_FOUND', 'Route not found']],
  [405, ['METHOD_NOT_ALLOWED', 'Method not allowed']],
  [409, ['CONFLICT', 'Resource conflict']],
  [413, ['PAYLOAD_TOO_LARGE', 'Request too large']],
  [415, ['UNSUPPORTED_MEDIA_TYPE', 'JSON required']],
  [429, ['RATE_LIMITED', 'Too many requests']],
  [500, ['INTERNAL_ERROR', 'Authentication request failed']],
  [503, ['UNAVAILABLE', 'Authentication unavailable']],
]);

const validId = value =>
  typeof value === 'string' &&
  /^[a-f0-9]{64}$/.test(value);

const jsonType = value =>
  typeof value === 'string' &&
  /^application\/json(?:\s*;|$)/i.test(value);

function allowedCookies(pathname) {
  if (pathname === `${PREFIX}/google/start`) {
    return new Set([ATTEMPT]);
  }

  if (
    pathname === `${PREFIX}/session` ||
    pathname === `${PREFIX}/profile` || pathname === DETAILS || pathname === LEARNING
  ) {
    return new Set([SESSION]);
  }

  return new Set([ATTEMPT, SESSION]);
}

function filterCookies(header, pathname) {
  if (!header) return '';

  if (
    typeof header !== 'string' ||
    header.length > 4096
  ) {
    throw new Error('Invalid cookie header');
  }

  const allowed = allowedCookies(pathname);
  const found = new Map();

  for (const part of header.split(';')) {
    const item = part.trim();
    const separator = item.indexOf('=');

    if (separator < 0) continue;

    const name = item.slice(0, separator);
    const value = item.slice(separator + 1);

    if (!allowed.has(name)) continue;

    if (found.has(name)) {
      throw new Error('Duplicate auth cookie');
    }

    found.set(name, value);
  }

  return [...found]
    .filter(([, value]) => validId(value))
    .map(([name, value]) => `${name}=${value}`)
    .join('; ');
}

function responseCookies(headers, pathname, status) {
  const values = headers['set-cookie'] || [];
  const allowed = allowedCookies(pathname);
  const result = [];
  const seen = new Set();

  for (const raw of values) {
    const first = raw.split(';')[0];
    const separator = first.indexOf('=');

    if (separator < 0) continue;

    const name = first.slice(0, separator);
    const value = first.slice(separator + 1);

    if (!allowed.has(name)) continue;

    if (seen.has(name)) {
      throw new Error('Duplicate response cookie');
    }

    seen.add(name);

    const clearing = value === '';

    if (!clearing && !validId(value)) {
      throw new Error('Invalid session identifier');
    }

    if (!clearing) {
      const allowedSet =
        (
          pathname === `${PREFIX}/google/start` &&
          name === ATTEMPT &&
          status === 200
        ) ||
        (
          pathname === `${PREFIX}/callback` &&
          name === SESSION &&
          status === 303 &&
          headers.location === '/account/?auth=success'
        );

      if (!allowedSet) {
        throw new Error('Unexpected session cookie');
      }
    }

    const age = clearing
      ? 0
      : name === ATTEMPT ? 300 : 28800;

    result.push(
      `${name}=${value}; Max-Age=${age}; ` +
      `Path=${PREFIX}; HttpOnly; SameSite=Lax`
    );
  }

  return result;
}

function callbackPath(raw, pathname) {
  if (raw === pathname) return pathname;

  if (
    !raw.startsWith(pathname + '?') ||
    raw.length > 8192 ||
    raw.includes('#') ||
    /%(?![a-f0-9]{2})/i.test(raw)
  ) {
    throw new Error('Invalid callback URL');
  }

  const params = new URLSearchParams(
    raw.slice(pathname.length + 1)
  );

  const clean = new URLSearchParams();
  const seen = new Set();

  for (const [key, value] of params) {
    if (
      !CALLBACK_KEYS.has(key) ||
      seen.has(key) ||
      value.length > CALLBACK_KEYS.get(key) ||
      /[\x00-\x1f\x7f]/.test(value)
    ) {
      throw new Error('Invalid callback parameter');
    }

    seen.add(key);
    clean.append(key, value);
  }

  return clean.size
    ? `${pathname}?${clean}`
    : pathname;
}

function validateAuthorizationUrl(value) {
  if (
    typeof value !== 'string' ||
    value.length > 8192
  ) {
    throw new Error('Invalid authorization URL');
  }

  const url = new URL(value);

  if (
    !/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(
      url.origin
    ) ||
    url.pathname !== '/auth/v1/authorize' ||
    url.username ||
    url.password ||
    url.hash ||
    url.searchParams.getAll('provider').length !== 1 ||
    url.searchParams.get('provider') !== 'google' ||
    url.searchParams.getAll('redirect_to').length !== 1 ||
    url.searchParams.get('redirect_to') !==
      `${ORIGIN}${PREFIX}/callback`
  ) {
    throw new Error('Invalid authorization destination');
  }

  return value;
}

function validMutationPayload(pathname, payload) {
  if (
    !payload ||
    typeof payload !== 'object' ||
    Array.isArray(payload)
  ) return false;

  const keys = Object.keys(payload);

  if (pathname === LEARNING) {
    try { learningContract.normalizePatch(payload); return true; }
    catch { return false; }
  }

  if (pathname === DETAILS) {
    try { academicContract.normalizePatch(payload); return true; }
    catch { return false; }
  }

  if (pathname !== `${PREFIX}/profile`) {
    return keys.length === 0;
  }

  if (
    !keys.length ||
    keys.some(key => key !== 'displayName' && key !== 'locale')
  ) return false;

  if (keys.includes('displayName')) {
    if (
      typeof payload.displayName !== 'string' ||
      [...payload.displayName].length > 80 ||
      /\p{Cc}/u.test(payload.displayName)
    ) return false;
  }

  if (keys.includes('locale')) {
    if (!['ar', 'en'].includes(payload.locale)) return false;
  }

  return true;
}

function validateSuccess(pathname, payload, expectedUser, learningPatch) {
  if (
    !payload ||
    typeof payload !== 'object' ||
    Array.isArray(payload)
  ) {
    throw new Error('Invalid authentication response');
  }

  if (pathname === `${PREFIX}/google/start`) {
    return {
      authorizationUrl: validateAuthorizationUrl(
        payload.authorizationUrl
      ),
    };
  }

  if (pathname === `${PREFIX}/session`) {
    if (
      payload.status === 'disabled' ||
      payload.status === 'guest'
    ) {
      return { status: payload.status };
    }

    if (
      payload.status === 'authenticated' &&
      typeof payload.user?.id === 'string' &&
      typeof payload.user?.email === 'string' &&
      payload.user.id.length <= 128 &&
      payload.user.email.length <= 254
    ) {
      return {
        status: 'authenticated',
        user: {
          id: payload.user.id,
          email: payload.user.email,
        },
      };
    }
  }

  if (pathname === `${PREFIX}/logout`) {
    if (
      ['guest', 'disabled'].includes(payload.status) &&
      [
        'confirmed',
        'unconfirmed',
        'not_applicable',
      ].includes(payload.revocation)
    ) {
      return {
        status: payload.status,
        revocation: payload.revocation,
      };
    }
  }

  if (pathname === LEARNING) {
    return learningContract.projectSnapshot(payload, expectedUser, learningPatch);
  }

  if (pathname === DETAILS) {
    return { details: academicContract.projectDetails(payload.details) };
  }

  if (pathname === `${PREFIX}/profile`) {
    const profile = payload.profile;

    if (
      profile &&
      typeof profile.userId === 'string' &&
      /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(profile.userId) &&
      typeof profile.displayName === 'string' &&
      [...profile.displayName].length <= 80 &&
      !/\p{Cc}/u.test(profile.displayName) &&
      ['ar', 'en'].includes(profile.locale) &&
      profile.role === 'student' &&
      typeof profile.createdAt === 'string' &&
      Number.isFinite(Date.parse(profile.createdAt)) &&
      typeof profile.updatedAt === 'string' &&
      Number.isFinite(Date.parse(profile.updatedAt))
    ) {
      return {
        profile: {
          userId: profile.userId,
          displayName: profile.displayName,
          locale: profile.locale,
          role: profile.role,
          createdAt: profile.createdAt,
          updatedAt: profile.updatedAt,
        },
      };
    }
  }

  throw new Error('Unexpected authentication response');
}

function createAuthBridge({
  port = 3001,
  timeoutMs = 40000,
  maxBytes = 32768,
  maxInFlight = 16,
} = {}) {
  let active = 0;

  return function bridge(req, res, pathname) {
    if (
      pathname !== PREFIX &&
      !pathname.startsWith(PREFIX + '/')
    ) {
      return false;
    }

    const id = randomUUID();

    function send(status, payload, extra = {}) {
      if (res.destroyed || res.writableEnded) return;

      res.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
        'Content-Security-Policy':
          "default-src 'none'; frame-ancestors 'none'",
        'X-Request-Id': id,
        ...extra,
      });

      res.end(
        payload === undefined
          ? ''
          : JSON.stringify(payload)
      );
    }

    function fail(status, extra = {}) {
      const [code, message] =
        ERRORS.get(status) || ERRORS.get(500);

      send(status, {
        error: {
          code,
          message,
          requestId: id,
        },
      }, extra);
    }

    const allowed = ROUTES.get(pathname);

    if (!allowed) {
      fail(404);
      return true;
    }

    const methods = Array.isArray(allowed)
      ? allowed
      : [allowed];

    const method = req.method;

    if (!methods.includes(method)) {
      fail(405, { Allow: methods.join(', ') });
      return true;
    }

    const mutation = method === 'POST' || method === 'PATCH';

    if (
      req.headers.origin &&
      req.headers.origin !== ORIGIN
    ) {
      fail(403);
      return true;
    }

    if (
      mutation &&
      (
        req.headers.origin !== ORIGIN ||
        req.headers['x-masar-auth'] !== '1'
      )
    ) {
      fail(403);
      return true;
    }

    if (
      mutation &&
      !jsonType(req.headers['content-type'])
    ) {
      fail(415);
      return true;
    }

    let target;
    let cookies;
    let expectedUser;
    let learningPatch;

    try {
      if (pathname === `${PREFIX}/callback`) {
        target = callbackPath(req.url, pathname);
      } else {
        if (req.url !== pathname) {
          throw new Error('Unexpected URL');
        }

        target = pathname;
      }

      cookies = filterCookies(
        req.headers.cookie,
        pathname
      );
      if (pathname === LEARNING) {
        const raw = req.headers[EXPECTED_USER];
        let count = 0;
        for (let i = 0; i < req.rawHeaders.length; i += 2) {
          if (req.rawHeaders[i].toLowerCase() === EXPECTED_USER) count++;
        }
        expectedUser = learningContract.canonicalId(raw);
        if (count !== 1 || raw !== expectedUser) throw new Error('Invalid account assertion');
      }
    } catch {
      fail(400);
      return true;
    }

    const bodyLimit = pathname === LEARNING ? learningContract.maxBytes : pathname === DETAILS ? 8192 : 1024;
    const responseLimit = pathname === LEARNING ? Math.min(maxBytes, learningContract.maxBytes) : maxBytes;
    const length = req.headers['content-length'];

    if (
      req.headers['transfer-encoding'] ||
      (
        method === 'GET' &&
        length !== undefined &&
        length !== '0'
      )
    ) {
      fail(400);
      return true;
    }

    if (pathname === LEARNING && mutation && typeof length === 'string' &&
        /^\d+$/.test(length) && Number(length) > bodyLimit) {
      fail(413);
      return true;
    }

    if (
      mutation &&
      (
        typeof length !== 'string' ||
        !/^\d{1,4}$/.test(length) ||
        Number(length) < 2 ||
        Number(length) > bodyLimit
      )
    ) {
      fail(400);
      return true;
    }

    if (active >= maxInFlight) {
      fail(429);
      return true;
    }

    active++;

    let upstream;
    let timer;
    let settled = false;

    function finish() {
      if (settled) return false;

      settled = true;
      active--;
      clearTimeout(timer);

      return true;
    }

    function unavailable() {
      if (!finish()) return;

      upstream?.destroy();

      send(503, {
        error: {
          code: 'BACKEND_UNAVAILABLE',
          message: 'Authentication backend unavailable',
          requestId: id,
        },
      });
    }

    function forward(body) {
      if (settled) return;

      const headers = {
        Accept: 'application/json',
      };

      if (cookies) {
        headers.Cookie = cookies;
      }
      if (pathname === LEARNING) headers['X-Masar-Expected-User'] = expectedUser;

      if (mutation) {
        headers.Origin = ORIGIN;
        headers['X-Masar-Auth'] = '1';
        headers['Content-Type'] = 'application/json';
        headers['Content-Length'] =
          Buffer.byteLength(body);
      }

      try {
        upstream = http.request({
          hostname: '127.0.0.1',
          port,
          method,
          path: target,
          agent: false,
          headers,
        }, incoming => {
          let bytes = 0;
          const chunks = [];

          incoming.on('error', unavailable);
          incoming.on('aborted', unavailable);

          incoming.on('data', chunk => {
            bytes += chunk.length;

            if (bytes > responseLimit) {
              unavailable();
              incoming.destroy();
              return;
            }

            chunks.push(chunk);
          });

          incoming.on('end', () => {
            if (settled) return;

            try {
              const status = incoming.statusCode;
              const extra = {};

              if (status === 303) {
                if (
                  pathname !== `${PREFIX}/callback` ||
                  !REDIRECTS.has(incoming.headers.location)
                ) {
                  throw new Error('Unsafe redirect');
                }

                extra.Location = incoming.headers.location;
              } else if (!jsonType(
                incoming.headers['content-type']
              )) {
                throw new Error('Invalid response type');
              }

              const setCookies = responseCookies(
                incoming.headers,
                pathname,
                status
              );

              if (setCookies.length) {
                extra['Set-Cookie'] = setCookies;
              }

              if (status === 303) {
                if (finish()) {
                  send(303, undefined, extra);
                }

                return;
              }

              if (ERRORS.has(status)) {
                if (finish()) {
                  fail(status, extra);
                }

                return;
              }

              if (status !== 200) {
                throw new Error('Unexpected status');
              }

              const payload = JSON.parse(
                Buffer.concat(chunks).toString('utf8')
              );

              const safe = validateSuccess(
                pathname,
                payload, expectedUser, learningPatch
              );

              if (finish()) {
                send(200, safe, extra);
              }
            } catch {
              unavailable();
            }
          });
        });

        upstream.on('error', unavailable);
        upstream.end(body);
      } catch {
        unavailable();
      }
    }

    timer = setTimeout(unavailable, timeoutMs);

    res.once('close', () => {
      if (finish()) upstream?.destroy();
    });

    req.once('error', unavailable);
    req.once('aborted', unavailable);

    if (method === 'GET') {
      forward();
      return true;
    }

    let bytes = 0;
    const chunks = [];

    req.on('data', chunk => {
      if (settled) return;

      bytes += chunk.length;

      if (bytes > bodyLimit) {
        if (finish()) fail(413);
        return;
      }

      chunks.push(chunk);
    });

    req.on('end', () => {
      if (settled) return;

      try {
        const payload = JSON.parse(
          Buffer.concat(chunks).toString('utf8')
        );

        if (
          !payload ||
          typeof payload !== 'object' ||
          Array.isArray(payload) ||
          !validMutationPayload(pathname, payload)
        ) {
          throw new Error('Invalid mutation body');
        }

        if (pathname === LEARNING) {
          learningPatch = learningContract.normalizePatch(payload);
          forward(JSON.stringify(learningPatch));
        } else forward(JSON.stringify(payload));
      } catch {
        if (finish()) fail(400);
      }
    });

    return true;
  };
}

module.exports = { createAuthBridge };
