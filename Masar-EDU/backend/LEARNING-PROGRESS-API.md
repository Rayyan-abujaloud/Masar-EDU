# Phase 05.5 / Part C — authenticated learning progress API

Candidate, development-only. No production deployment, no browser/bridge
changes, no actual cloud migration. See ../LEARNING-SYNC-ARCHITECTURE.md
for the frozen browser handoff and conflict/recovery semantics. Part C
implements the real backend transport, not a simulated production API.

## Fixed contract

GET and PATCH `/api/v1/auth/learning/progress`. These routes use the existing
httpOnly application session cookie. Both require one canonical lower-case
UUID in `X-Masar-Expected-User`; compare it to the identity independently
verified by the auth service. The header is a precondition only, not an
identity selector. A cookie swap must fail with 403 before repository access.
No query parameters, no GET body, no body identity. PATCH requires trusted
Origin, X-Masar-Auth: 1, JSON and a maximum raw request body of 4096 bytes.
The mutation guard and exact semantic validator reject malformed values,
including duplicate item keys; no extras or coercion. The fixed route does
not support HEAD/POST/PUT/DELETE/OPTIONS/TRACE. The backend and app logs
do not expose the asserted header or payload.

Success is a top-level canonical snapshot with exactly version: 1, userId,
revision, completedChapters and passedLabs. Neither timestamp, mask, role,
email, token nor additional repository fields are returned. PATCH accepts
only baseRevision and changes, preserving the agreed bounded 15-item design.
Current-revision no-op is 200; stale revision is 409 (even for a no-op).
The response is projected explicitly and the server checks identity, sorted
unique ID arrays, revision and acknowledgement of PATCH intents. The repository
is the source of truth; 200 with an empty snapshot is only returned by a
successful verified read or no-op. Non-200 replies use the existing safe
error envelope. 400 invalid request, 401 invalid/missing session, 403 access
or identity assertion denied, 405 unsupported method, 409 stale revision,
413 excessive body, 415 non-JSON, 429 rate limit, 503 service/DB/repository
unavailable. No snapshot is included in errors. Use a fresh GET after
409 or uncertain acknowledgement; no blind overwrite.

The server derives and passes the verified UUID to the Part B repository.
Its per-transaction schema check requires schema 4. Session verification
is performed before repository access; requests already accepted before
logout may complete against the correct original account. Frontend must
discard stale completions according to its generation guard.

## Handoff to Mahmoud (Part D/E)

After Rayyan's local backend tests and GitHub checks pass, create the
frontend branch from that pushed commit. Do not change auth API semantics.
The existing auth bridge does NOT yet forward this route. Implement its
fixed route allowlist, allowed session cookie, expected-user header,
409/status mapping, strict size and field projection, and same-origin client
operations per architecture. Use isolated mocks with the exact contract
until integrated; do not weaken backend guards, store identities or tokens,
read secrets, or apply the cloud migration. The general capabilities flag
cloudSync intentionally remains false until actual scoped integration has
been approved. Do not mistake a disabled pilot flag for an empty account.

The CI workflow includes both cloud-learning-sync and
cloud-learning-sync-frontend branches, runs the existing backend suite
(including new learning HTTP and route tests), browser account regression,
and disposable database integration/restore. The real DB integration test
now drives the new API with a synthetic OAuth provider against local test
PostgreSQL. It must pass before handoff. Remaining frontend sync tests must
be added by Mahmoud and exercised in CI at integration.

Run locally from Masar-EDU/backend:
```powershell
npm.cmd run lint
npm.cmd run typecheck
npm.cmd test
npm.cmd run test:db
npm.cmd run db:restore:test
```
Use the disposable db-test container; no .env.migration files or Supabase
connections are needed. Cloud backup/restore and migration remain a later
explicitly approved integration step.
