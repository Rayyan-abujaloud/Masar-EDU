# Phase 05.5 / Part B — learning progress database

Part B established the database; Part C now adds the authenticated development API.
No frontend behavior or deployment in either part.
The source of truth for the API and synchronization semantics is
../LEARNING-SYNC-ARCHITECTURE.md. This implementation covers the bounded
Java 1 pilot only (7 chapter flags, 8 lab flags), not exams, notes, code,
grades, planner, analytics, study time or identity/profile synchronization.

## Database and service boundary

Migration 0004 adds a private row per account. It leaves all previous
migrations and existing rows intact. DB schema version becomes 4; the
application package version remains 2.18.0 until final release approval.
The runtime readiness probe expects schema 4: until the approved cloud
migration is performed, a configured cloud schema 3 will be reported as
not ready. Do not migrate cloud to fix that during local development.

Bit n-1 represents item n. Masks are constrained, private storage internals.
The existing profile timestamp trigger is reused. RLS relies on the trusted
backend setting its independently verified UUID with transaction-local
set_config; the runtime database role itself must never be given to a
browser or untrusted caller. Its restricted grants and membership are checked.
Direct provider API roles may not read or mutate the learning table.
The user does not get an API that sets identity, revision, masks or timestamps.

## Repository and API handoff

- runtime.learningProgress (available only when a database is configured)
- createLearningProgressRepository(client).read(verifiedUserId)
- createLearningProgressRepository(client).update(verifiedUserId, input)
- parseLearningPatch, normalizeLearningIdentity, applyLearningPatch,
  projectLearningSnapshot in learning-progress-contract.ts.
- LearningProgressValidationError (400), LearningProgressConflictError (409),
  LearningProgressUnavailableError (503). These are repository-level error
  classes, not a replacement for the existing safe HTTP error handler.
- MAX_LEARNING_PATCH_BYTES is the contract limit; raw body bounds are enforced at the backend in Part C and must also
  be enforced at the bridge in Part D. Do not rely on the repository
  to validate wire length, HTTP methods or duplicate header handling.
- Part C adds actual session verification, X-Masar-Expected-User assertion
  and safe HTTP errors on the two fixed routes. Only the identity derived from a
  verified session may be passed to this repository. Mask columns and
  timestamps never leave the repository projection.
- SELECT on missing row is canonical empty rev 0; no write. No-op PATCH at
  matching revision performs no creation/update. Stale PATCH, even no-op,
  raises conflict. Changing PATCH may initialize the parent and progress
  row in a single transaction, then uses atomic compare-and-swap on
  revision and base masks. A failed CAS rolls the transaction back. A
  successful batch advances revision once; 32-bit revision never wraps.
- cloudSync remains false; no frontend or bridge integration is introduced yet.

## Local checks, before any cloud work

From Masar-EDU, use the disposable DB test service only:
```powershell
docker compose -f docker-compose.db-test.yml up -d --wait --wait-timeout 120
Set-Location .\backend
npm.cmd run lint
npm.cmd run typecheck
npm.cmd test
npm.cmd run db:generate
npm.cmd run test:db
npm.cmd run db:restore:test
```

Run each command with a stop-on-failure guard. The integration test uses
the existing fixed local-test database URL; no .env.runtime/.env.migration
is opened by it. It exercises an ordered schema-2/3/4 upgrade or a repeat
against existing disposable history, preserves synthetic old student
profiles, tests the exact revision and mask behavior, first-write races,
cross-account access, restricted privileges, no-scope read, rollback,
overflow, cascade cleanup, and old catalog regressions. Restore drill
supports schemas 1–4; schema 4 validates restored learning ACL and RLS.

Do NOT run db:migrate against .env.migration at this stage. Only after
Part C + frontend integration, full local checks and approval: take a
scoped pre-0004 backup, restore it into disposable PostgreSQL (schema 3),
apply the migration on the approved development cloud, re-run migration
to verify no-op, check schema/role/TLS and RLS/ACL, test accounts, and
confirm clean Git/secret scan before release.
