# Phase 05.2 — Supabase Database Architecture (Part A / Rayyan)

Candidate for v2.16.0, based on v2.15.0. Development use only. This patch does not deploy anything, contact Supabase, or change browser files. Student accounts, enrollment/profiles, personal learning records, RLS for student-specific data and cloud synchronization are later phases; local storage is still authoritative. Do not expose `masar` through PostgREST. No `service_role` key or Supabase JS client is needed for this phase.

## Architecture and source of truth

Fastify → read-only Drizzle catalog repository → postgres.js (max 2 runtime connections) → Supabase session pooler (5432) over authenticated TLS. The existing five system routes and fixed read-only bridge remain unchanged in path/method. The dedicated `masar` schema contains `schema_state`, `courses`, `chapters`, `concepts`; real initial catalog: 1 Java course, 7 chapters, 26 concepts from v2.15.0. Composite keys enforce concept-to-chapter membership. Bilingual titles, positive chapter numbers, unique stable IDs, nonempty labels and indexed chapter lookup. No student records or mock data. `masar_migrations.history` contains names, SHA256 hashes and timestamps. Versioned SQL under `migrations/` is canonical; ordered/checksummed transaction with advisory lock. Do not edit an applied file; add next numbered SQL migration and matching Drizzle declarations. `npm run db:generate` checks whether Drizzle Kit can generate SQL from the typed schema; output `drizzle-generated/` is scratch only (ignored), not applied or used as the migration history. Review generated DDL and security changes before adding a new canonical migration. Never run drizzle-kit push on the shared DB.

The initial migration creates `masar_runtime` NOLOGIN; the explicit provisioning command sets a generated password and enables login, with SELECT-only grants on four catalog tables and RLS read policies. No writes, DDL in `masar`, migration journal access, or API-role exposure. This is scoped least privilege for our schema, not a guarantee of no access to any built-in/public Supabase objects. Future student-specific policies require separate authorization design. Admin URI is needed only for schema migrations and backup, never in Docker runtime env or browser.

## Rayyan — installation and acceptance on Windows

Extract the patch into **outer** Git root (contains `.git`, `.github`, inner `Masar-EDU`). Keep branch `feature/database-architecture`. No `.env`, certificates, passwords, node_modules or generated build files are included. Commands below assume the **inner** directory contains `docker-compose.yml`, with backend commands run in `backend/`.

### 1. Before touching Supabase

```
cd backend
npm.cmd ci
npm.cmd run lint
npm.cmd run typecheck
npm.cmd test
npm.cmd run db:generate
npm.cmd audit
```

Expected unit/API result: 16 tests (existing 9 + 6 database unit tests + 1 API integration-contract test), zero failures. Existing 35 JavaScript frontend/bridge/regression tests should still pass. Confirm `drizzle-generated` remains ignored. The dependency versions, overrides, approvals and lockfile from Rayyan's upload are retained; only package version and scripts changed. Compatibility of overridden esbuild must pass generation and build locally.

### 2. Disposable local PostgreSQL before cloud writes

From inner project (not backend):

```
docker compose -f docker-compose.db-test.yml up -d --wait --wait-timeout 120
cd backend
npm.cmd run test:db
npm.cmd run db:restore:test
```

This starts a separate temporary PostgreSQL 17 with a fixed test password, only bound to loopback 55432, tmpfs storage. It is NOT Supabase and never receives Supabase credentials. The database integration test applies/reapplies the canonical migration, checks checksum mismatch, rollback, FK/check constraints, real Drizzle reads and role/RLS permissions. The restore drill creates a random local test DB, uses pg_dump/pg_restore, verifies the restored data and scoped grants, then deletes only its own temporary database. Local test-only role passwords can be rotated by tests. To reset fixtures, stop/remove **only** this disposable compose service; from inner root `docker compose -f docker-compose.db-test.yml down` (does not remove backend if no --remove-orphans). Do not use `docker compose down -v` on unrelated services.

### 3. Prepare local secrets (only once)

Run in backend: `node scripts/prepare-local.mjs`. Reads the previously tested DATABASE_MIGRATION_URL from your existing `.env`, copies the official downloaded `~/Downloads/prod-ca-2021.crt` to `backend/certs/`, creates `.env.migration` exclusively, then removes the admin line from the ordinary `.env` (preserves other settings). No credentials printed. If partial failure, do not delete either file; reconcile locally. Manual alternative: copy `.env.migration.example` to `.env.migration`, set actual admin URI and cert path, remove old admin line from `.env`. Keep env files ignored, do not share screenshots, and do not sync credentials via OneDrive if possible. These dev paths are inside your existing OneDrive repo; consider moving the repo outside OneDrive or excluding credential files. File mode 0600 is best-effort on Windows; use OS ACLs/password manager. The certificate is not a password but must be downloaded from your own trusted Supabase dashboard. No TLS bypass. `DATABASE_MODE=supabase` requires the official CA, expected pooler hostname, port 5432, database postgres and correct role-prefixed username. Local unencrypted mode is only allowed for explicit `NODE_ENV=test`, loopback port 55432, database `masar_test` and fixed role.

### 4. Apply the first migration only after local acceptance

This targets the newly created development Supabase project, **not** production. Review SQL first, confirm expected project, no other schema or role named `masar`, `masar_migrations`, `masar_runtime` already exists. Do not run on an existing non-Masar database. Run from backend:

```
npm.cmd run db:migrate
npm.cmd run db:migrate
npm.cmd run db:provision
npm.cmd run db:check
```

Expected: `Migration complete: 1 applied`, then `0 applied`, `Runtime role provisioned`, `Runtime database: READY`, `Verified role: masar_runtime`, schema 1, course 1, Java chapters 7, concepts 26. Provision creates `.env.runtime` exclusively using a cryptographically random password. If provisioning fails, preserve the new file and check the role state before retrying; do not reset a shared role password blindly. No auto-migrations on server start. Supabase admin privileges and custom-role pooler behavior must be validated by these steps; if unexpected failure, stop and share only sanitized error code. Supabase dashboard may show no migration entries because our separate SQL ledger is the source of truth, not the dashboard migration tool.

### 5. Runtime integration

Local backend without DB stays available by default (`disabled`) if `.env.runtime` absent. For manual backend start, `npm.cmd start` reads `.env` then `.env.runtime`. For Docker, do not use the manual backend simultaneously. From inner root:

```
docker compose -f docker-compose.yml -f docker-compose.supabase.yml up --build -d
# Wait for readiness, then inspect status
docker compose -f docker-compose.yml -f docker-compose.supabase.yml ps
```

Overlay injects only `.env.runtime`, binds the cert read-only and leaves original loopback-only backend security settings intact. Do not include `.env.migration` in container. For no-DB mode, use original `docker compose up --build -d backend`. Runtime is a background probe with cached status so the 2s bridge deadline is not blocked by remote connection time. Poll 15s, max 2 connections, bounded timeouts; stale readiness expires; shutdown drains pool. The API includes `checks.database` in readiness (`disabled | checking | ready | unavailable`). `application` remains consistent with HTTP 200/503 to preserve existing browser client. `capabilities.database` indicates configured capability, not readiness. `/health/live` still HTTP 200 if DB down. `/health/ready` 503 while checking/unavailable and 200 when ready or intentionally disabled. Existing UI can show degraded until Mahmoud adds a dedicated database indicator. Test DB down/recovery against local disposable fixtures or temporarily stop network connection to DB, not by pausing shared Supabase or changing passwords. Existing local learning must continue.

### 6. Backup / recovery

From backend `npm.cmd run db:backup` creates a custom-format PostgreSQL dump of **only masar + masar_migrations** under ignored `backups/` using a Docker PostgreSQL 17 client, TLS verify-full, admin credentials via child environment (not argv/stdout), binary output via file descriptor. Local Docker admins can inspect env, so only run on trusted device. This is not a complete Supabase project backup (does not include auth/storage/other schemas/global roles). ACL/ownership are intentionally portable and the restore drill reapplies current reviewed grants. For actual scoped cloud dump recovery verification, first start test container and run `test:db`, then `npm.cmd run db:restore:test -- "backups/<file>.dump"`. Only restore to disposable local test service; no cloud restore command included. Keep dump access controlled and outside synced folders when possible. Backup and restore code still require actual Docker validation; avoid promising disaster recovery before passing the drill. Never import existing students or real production data into the test fixture.

### 7. Handoff to Mahmoud

Only after local tests, cloud migration/role check, Docker ready/degraded/recovery, scoped backup and local restore drill pass, review `git status --short`, staged diff (no real .env/certs/backups), commit and push `feature/database-architecture` (do not merge main or tag). Share restricted dev runtime connection privately if needed, not admin credentials; Mahmoud can also use no-DB mode for UI development. Do not give him admin migration URL. Mahmoud creates `feature/database-frontend-integration` from Rayyan's branch; use `checks.database` status and capabilities contract above. Integration PR into `feature/database-architecture`, final QA, PR into main and tag v2.16.0 only after both parts. Existing release list/home animation/local storage untouched.

## Authoring QA and remaining limitations

Source and lockfile inspected. TypeScript syntax transpilation: 12 files, 0 syntax diagnostics; pure config/health/migration-plan tests: 9/9 (3 existing + 6 new), frontend/bridge/legacy 35/35. No new package versions. Full npm ci could not complete in this environment (dependencies not cached, registry unreachable within attempted timeout), so full typecheck, ESLint, Fastify tests, Drizzle generation, SQL migrations, live Postgres/Supabase, Docker, cloud backup and restore remain required on developer device/CI. No live credentials were present in the supplied archive, no remote changes were made. The package is a candidate, not a production release. See official Supabase connecting-to-postgres, SSL enforcement and Postgres roles docs for deployment constraints; Drizzle schema/generate docs for tooling.

## Backend container security hardening

The backend uses a pinned Node.js 24 Debian 13 build image and a
pinned Distroless Node.js 24 runtime image.

- Multi-stage build with production dependencies only.
- Non-root runtime UID/GID 65532.
- No shell or npm in the runtime image.
- Read-only filesystem, dropped capabilities and resource limits.
- Docker health checks use /nodejs/bin/node.
- Supabase runtime credentials remain separate from migration credentials.
- TLS certificate verification remains mandatory.
- CI compatibility matrix covers Node.js 24 and 26.

### Local security verification

- Backend unit and API tests: 16/16 passed.
- Legacy regression tests: 35/35 passed.
- Real PostgreSQL integration: 1/1 passed.
- Experimental Distroless Supabase readiness and TLS checks passed.

### Experimental Docker Scout comparison

| Metric | Previous image | Distroless candidate |
| --- | ---: | ---: |
| Critical CVEs | 2 | 0 |
| High CVEs | 33 | 0 |
| Medium CVEs | 19 | 0 |
| Low CVEs | 45 | 8 |
| Total reported CVEs | 99 | 8 |
| Image size | 93 MB | 63 MB |
| Packages | 358 | 108 |

The experimental scan reported a 91.9% reduction in CVEs.
Eight low-severity findings remain. Scan results are point-in-time
observations, not a guarantee of security.

Review pinned image digests regularly, apply security updates,
rebuild, rescan and rerun regression tests before approval.
The final integrated image requires separate verification.


## Final Part A Validation - v2.16.0 Candidate

Validation date: 2026-12-18
Branch: feature/database-architecture
Status: Local validation completed; CI and frontend integration pending.

### Final Docker Security Validation

- Final integrated Distroless image verified.
- Node.js 24 runtime with pinned image digests.
- Non-root execution and read-only filesystem.
- Critical CVEs: 0.
- High CVEs: 0.
- Medium CVEs: 0.
- Low CVEs: 8.
- Image size: 63 MB.
- Installed packages: 108.
- Automatic database connection recovery verified.
- Backend recovered without a container restart.

### Database Security Validation

- Supabase TLS certificate verification passed.
- Runtime role: masar_runtime.
- Schema version: 1.
- Catalog: 1 course, 7 chapters, 26 concepts.
- RLS enabled on all four catalog tables.
- Runtime catalog permissions restricted to reading.
- Administrative privileges denied.
- Migration schema and journal access denied.
- Arabic content: 34 titles containing Arabic characters.
- Unicode replacement characters: 0.
- Migration checksum integrity verified.
- Pending migrations: 0.

### Environment Conflict Protection

Database administration commands now read their dedicated
configuration files directly rather than relying on inherited
database environment variables.

- db:check: conflict regression passed.
- db:migrate: conflict regression passed; 0 migrations applied.
- db:backup: conflict regression passed.
- db:provision: configuration isolation and role validation improved.

Do not rerun provisioning against an already provisioned
Supabase database. Existing runtime credentials must be preserved.

### Final Regression Results

- Backend tests: 16/16 passed.
- PostgreSQL integration: 1/1 passed.
- ESLint: passed.
- TypeScript typecheck: passed.
- Scoped backup: passed.
- Local restore drill: passed.
- Restored schema, catalog, migration history and restricted ACL verified.

### Secrets Protection

- Credential files, certificates and database dumps excluded from Git.
- Suspicious connection strings reviewed.
- No current database credential matches found in flagged files.
- Secret scanning is limited in scope and is not a full history audit.
- Store credentials and backups outside cloud-synchronized folders.

### Release Gates

- Final staged Git review.
- Feature branch commit and push.
- GitHub Actions verification on Node.js 24 and 26.
- Frontend integration by Mahmoud.
- Joint integration testing and approval.
- Merge and v2.16.0 release only after approval.

### Known Limitations

- Eight low-severity container findings remain.
- Vulnerability scans are point-in-time observations.
- Cloud runtime provisioning was not repeated to avoid credential rotation.
- Student authentication, personal records and cloud synchronization
  remain outside Phase 05.2 Part A scope.
- Local student data remains authoritative until a later migration phase.
