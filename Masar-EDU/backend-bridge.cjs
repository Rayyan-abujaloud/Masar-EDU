'use strict';
// Phase 05.1: fixed local read-only bridge, not a generic reverse proxy.
const http = require('node:http');
const { randomUUID } = require('node:crypto');
const ROUTES = new Set(['/health/live', '/health/ready', '/api/v1/system/status', '/api/v1/system/version', '/api/v1/system/capabilities']);
function createBackendBridge({ port = 3001, timeoutMs = 2000, maxBytes = 65536, maxInFlight = 16 } = {}) {
  let active = 0;
  return function bridge(req, res, pathname) {
    if (!ROUTES.has(pathname)) return false;
    const id = randomUUID();
    const send = (status, payload, requestId = id, extra = {}) => {
      if (!res.destroyed && !res.writableEnded) {
        res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'X-Request-Id': requestId, ...extra });
        res.end(JSON.stringify(payload));
      }
    };
    const fail = (status, code, message, extra) => send(status, { error: { code, message, requestId: id } }, id, extra);
    if (req.method !== 'GET') { fail(405, 'METHOD_NOT_ALLOWED', 'Only GET is supported', { Allow: 'GET' }); return true; }
    if (req.url !== pathname || req.headers['content-length'] && req.headers['content-length'] !== '0' || req.headers['transfer-encoding']) { fail(400, 'VALIDATION_ERROR', 'Invalid request data'); return true; }
    if (req.headers.origin && req.headers.origin !== 'http://127.0.0.1:5500') { fail(403, 'FORBIDDEN', 'Access denied'); return true; }
    if (active >= maxInFlight) { fail(429, 'RATE_LIMITED', 'Too many requests'); return true; }
    active++;
    let upstream, timer, settled = false;
    const finish = () => { if (settled) return false; settled = true; active--; clearTimeout(timer); return true; };
    const unavailable = () => { if (finish()) { upstream?.destroy(); fail(503, 'BACKEND_UNAVAILABLE', 'Local backend is unavailable'); } };
    try {
      upstream = http.request({ hostname: '127.0.0.1', port, method: 'GET', path: pathname, agent: false, headers: { Accept: 'application/json' } }, incoming => {
        let bytes = 0;
        const chunks = [];
        incoming.on('error', unavailable);
        incoming.on('aborted', unavailable);
        if (!/^application\/json(?:\s*;|$)/i.test(incoming.headers['content-type'] || '')) { incoming.destroy(); return unavailable(); }
        incoming.on('data', chunk => { bytes += chunk.length; if (bytes > maxBytes) { incoming.destroy(); unavailable(); } else chunks.push(chunk); });
        incoming.on('end', () => {
          if (settled) return;
          try {
            const payload = JSON.parse(Buffer.concat(chunks).toString('utf8'));
            const status = incoming.statusCode;
            if (!payload || typeof payload !== 'object' || Array.isArray(payload) || ![200, 400, 403, 404, 429, 500, 503].includes(status)) return unavailable();
            const remoteId = incoming.headers['x-request-id'];
            const requestId = typeof remoteId === 'string' && /^[a-zA-Z0-9-]{1,80}$/.test(remoteId) ? remoteId : id;
            if (finish()) send(status, payload, requestId);
          } catch { unavailable(); }
        });
      });
      upstream.on('error', unavailable);
      timer = setTimeout(unavailable, timeoutMs);
      res.once('close', () => { if (finish()) upstream.destroy(); });
      upstream.end();
    } catch { unavailable(); }
    return true;
  };
}
module.exports = { createBackendBridge };
