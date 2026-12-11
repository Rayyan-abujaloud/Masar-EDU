MASAR EDU | Phase 05.1 Part B — Frontend & Backend Integration
Base commit: a6bb843 (Rayyan Backend Foundation)
Target: v2.15.0 after final integration and approval, not a release yet.

IMPLEMENTATION
- dist/backend-client.js: fixed same-origin GET routes, response validation,
  timeout, cancellation, safe errors, request ID, measured response latency.
- dist/backend-health.js + .css: diagnostic page /system-health/ and shared
  sidebar indicator. Full page checks all five endpoints; other pages probe
  liveness and readiness only. Healthy polling every 30s; failed checks retry
  after 10, 20, 40, then at most 60s. Hidden pages suspend checks. Manual refresh
  is available and overlapping requests are coalesced. Last successful check
  is session/page-local, not persistent. Unavailable metrics are not invented.
- Backend capabilities display the reported booleans (not implemented is not
  an outage). Distinguishes readiness 503 from a bridge outage, rate limits,
  missing routes, timeout, network and invalid responses. No raw upstream errors.
- Existing Arabic/English localization, dark palette and responsive sidebar.
- No new dependencies, student storage keys, migrations, auth, DB or cloud sync.
  Local learning remains independent; Docker execution still requires its runner.
- build.cjs regenerates the common page shell and catalog. Existing learning
  assets, homepage animation script, backend service and runner are unchanged.
- Existing GitHub Actions workflow now includes the new frontend unit tests.

INSTALL ON MAHMOUD'S BRANCH
1. Verify branch feature/backend-frontend-integration and a clean working tree.
   Base should include commit a6bb843. Extract candidate ZIP into the OUTER
   repository root C:\Users\mhmou\Masar-EDU (contains .git and inner Masar-EDU).
   Merge folders and replace only files supplied in the candidate; do not delete
   other files. The patch already contains generated HTML and catalog; no build
   step is required for installation. Restart runner only if necessary.
2. With backend and runner running, paste in browser:
   http://127.0.0.1:5500/system-health/
   All five checks should report HTTP 200, actual version, uptime, latency.
   Only backend capability is enabled in Phase 05.1. Switch language, collapse
   sidebar and use mobile viewport; make sure paths and numeric values are LTR.
3. Stop only backend with Ctrl+C (leave node runner.cjs running). Click Refresh
   checks; Local mode should appear, unavailable metrics show dashes. Check the
   home Java animation, Exam Center and planner still work. Existing data must
   remain unchanged. Restart backend from backend/ with npm.cmd start; leave
   health page visible and check automatic reconnection (up to 60s backoff).
4. In inner Masar-EDU directory:
   node --test tests/test_backend_client.cjs tests/test_backend_bridge.cjs tests/test_content_expansion.cjs tests/test_planner.cjs tests/test_adaptive.cjs tests/test_adaptive_polish.cjs tests/test_analytics.cjs tests/test_coding_engine.cjs tests/test_advanced_exam.cjs tests/test_guided_lab.cjs
   Expected after Final Polish: 35 passing tests. In backend/ npm.cmd test (9 additional tests).
5. Optional automated browser fixture: with ports 5500/3001 free, Python with
   Playwright installed and CHROMIUM_PATH set to a Chromium executable:
   python tests/test_backend_health_ui.py
   It loads actual HTML/scripts/styles in Chromium, forwards API calls to real
   Node Runner/bridge and uses a controlled local API fixture; not a live Fastify
   integration test. Tests deliberately switch the fixture off and on.
6. Review changes and commit/push only after manual acceptance:
   git push -u origin feature/backend-frontend-integration
   Open PR with base feature/backend-foundation and compare feature/backend-frontend-integration.
   Final combined QA before PR to main and v2.15.0 tag. Do not tag now.

CANDIDATE QA
31 Node tests passed in authoring environment (7 new + 24 regression/bridge).
Chromium fixture scenario passed: five routes, capabilities, degradation, 429,
actual upstream TCP outage through bridge, automatic recovery, Arabic mobile,
offline home/exam/planner, no uncaught JS errors. Browser direct loopback
navigation blocked by environment; fixture DOM harness used instead.
Live Fastify + Windows + Docker end-to-end and complete visual acceptance
remain to be checked on developer devices. No claim of production readiness.

FINAL POLISH — Part B (apply over the frontend integration candidate)
- A resumed hidden tab immediately clears stale metric/capability results and
  checks again, preserving the previous check timestamps only.
- During ordinary refresh, the banner identifies previous-check values.
- Cancelling before dispatch sends no requests. Superseded probes cannot
  overwrite newer state; reentrant refresh calls coalesce.
- HTTP 403 and other non-success statuses retain their safe classification
  even if the upstream response is not JSON. No raw error body displayed.
- Refresh preserves keyboard focus using aria-disabled and a guarded handler;
  visible focus styles, narrow-screen label wrapping, LTR timestamps and
  reduced-motion styling for new controls.
- Authoring QA: 35 Node tests passed (11 client + 24 legacy/bridge). Chromium
  fixture scenario passed including simulated visibility resume and keyboard
  refresh focus. Live Fastify and Docker are not run by this polish harness.
- Extract this incremental ZIP into the outer repository root after applying
  the candidate. Refresh browser with Ctrl+F5. Repeat the Node suite, verify
  local mode/reconnection, and run backend lint/typecheck/tests before merging.
- No changes to Rayyan's backend, runner, learning assets, or generated HTML.
