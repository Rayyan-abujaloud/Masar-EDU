MASAR EDU | Phase 05.1 — Backend Foundation | Rayyan candidate
Base: v2.14.0 (57d8031), reconstructed from released ZIP patches.
Target: v2.15.0 only AFTER Mahmoud's integration and final acceptance.

SCOPE
New Fastify/TypeScript service, TypeBox schemas, error handling, logging,
local-only security, developer Swagger, Docker Compose and CI configuration.
Five GET routes are bridged through the existing runner at port 5500.
No DB, auth, remote code execution, sync, student data migration or UI changes.
All existing content, storage, and frontend files remain unchanged.

FIRST INSTALL (Windows PowerShell, inside inner Masar-EDU directory)
1. Stop existing runner (Ctrl+C). Verify a clean main at v2.14.0.
2. git switch -c feature/backend-foundation
3. Extract candidate ZIP into OUTER repository root (contains .git and Masar-EDU).
   Merge folders; do not delete existing files. .github must be at repo root.
4. cd backend
   npm.cmd install
   npm.cmd run typecheck
   npm.cmd run lint
   npm.cmd test
   npm.cmd run build
   npm.cmd start
   NOTE: npm install creates package-lock.json on the first installation.
   Commit the actual lockfile, never node_modules or .env. Subsequently use npm ci.
   No lockfile is supplied because the authoring environment cannot reach npm.
5. Open a separate PowerShell at inner Masar-EDU: node runner.cjs
6. Check http://127.0.0.1:3001/docs/ and http://127.0.0.1:5500/health/live
   Use 127.0.0.1 (runner explicitly restricts Host). No public port exposure.
7. Run legacy + bridge regression in inner Masar-EDU:
   node --test tests/test_content_expansion.cjs tests/test_planner.cjs tests/test_adaptive.cjs tests/test_adaptive_polish.cjs tests/test_analytics.cjs tests/test_coding_engine.cjs tests/test_advanced_exam.cjs tests/test_guided_lab.cjs tests/test_backend_bridge.cjs
8. Stop host backend (Ctrl+C) before Docker test to free port 3001.
   From inner Masar-EDU: docker compose up --build -d --wait backend
   docker compose ps
   docker compose logs backend
   Invoke-RestMethod http://127.0.0.1:3001/health/ready
   docker compose down
9. With backend stopped, website should still load and local Studio should work.
   http://127.0.0.1:5500/api/v1/system/status returns HTTP 503 in this case.
10. Reopen site and smoke-test Java execution, exam bank, planner, chapter 7.

CONFIGURATION
Defaults are sufficient. Optionally copy backend/.env.example to backend/.env.
Direct backend may use PORT other than 3001, but the bridge intentionally fixes
its destination at 127.0.0.1:3001; use default for integration. Production mode
is local-only in this phase and docs are forbidden. Not a deployment package.
Docker binds inside the container to 0.0.0.0; host publishes loopback only.
No external network exposure, no Docker socket mounts, no secrets in the image.

RAYYAN -> MAHMOUD HANDOFF
After actual backend tests, Docker smoke, and local UI checks pass:
  git status --short
  git add -A
  git --no-pager diff --cached --stat
  git commit -m "feat: Phase 05.1 backend foundation core"
  git push -u origin feature/backend-foundation
Do NOT merge main or tag yet. Mahmoud branches from pushed backend foundation:
  git fetch origin
  git switch -c feature/backend-frontend-integration origin/feature/backend-foundation
He implements developer health UI, connection indicator and API client using
relative URLs. See backend/README.md for contract. His PR base is
feature/backend-foundation. After review, integration and final acceptance,
Rayyan opens PR from feature/backend-foundation to main and tags v2.15.0.

VERIFICATION LIMITATIONS
Baseline old Node tests: 19 passed. After patch: 24 legacy + bridge tests passed.
Independent config tests: 3 passed. Full Fastify runtime, dependency lock,
TypeScript typecheck, ESLint, Swagger browser and Docker must be verified locally.
No direct access to private GitHub checkout; compare against actual branch.
