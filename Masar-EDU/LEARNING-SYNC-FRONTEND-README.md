# Phase 05.5 — frontend handoff (Mahmoud)

Base: Rayyan’s tested and pushed Part B/C backend handoff commit on feature/cloud-learning-sync.
Branch: feature/cloud-learning-sync-frontend. PR into feature/cloud-learning-sync.
API, server persistence and revision semantics are in LEARNING-SYNC-ARCHITECTURE.md.
No cloud credentials, migration, deployment, release tag or platform redesign
during frontend development. Use mocked routes and isolated browser storage.

## A. Scope lifecycle and privacy

- Default remains device-only. Offer an explicit "Enable chapter and lab sync"
  action in Account after a verified session. Explain exactly the first slice
  and exclusions in Arabic and English. Enable only after a valid GET of the
  same current session; failure is not an empty account. Enabling does not
  import legacy data. No remote writes until explicit consent and valid intent.
- Store an account-specific opt-in and one versioned local state record in
  IndexedDB. Derive its opaque key from SHA-256 of a fixed domain prefix plus
  lower-case UUID of the verified session in memory. Define exact prefix as
  UTF-8 'masar-learning-sync:v1:' concatenated with UUID; hex lower-case digest.
  No raw UUID, email, auth cookies/tokens, session data, or identity in
  localStorage/sessionStorage or the record; strip userId from confirmed snapshot
  before storage, never store raw responses. Hash is pseudonymous, not encryption.
  Browser data is accessible to someone with access to that OS/browser profile.
  Do not claim encrypted/device-level protection. No persisted active-account ID.
- Record contains schema version, local opt-in, confirmed revision/flags,
  bounded pending intents with base/desired and monotonic local generation,
  plus device-only per-account practice score, last path/scroll, started values
  needed by the progress adapter. Do not transmit those local-only fields.
  Use transactions for read-modify-write, stale response/base detection and
  cross-tab coordination (e.g. one flush writer with Web Locks if available,
  plus transactional state updates and revision guards). If safe coordination
  or durable storage cannot be established, stop sync writes and surface
  unavailable; never fall back to shared legacy keys for account mutations.
  No unbounded queue. Cache invalid/corrupt -> unavailable/review, not reset.
- Async initialization must gate scoped progress readers/writers until scope
  resolved; do not flash another account's state. On full navigation or reload,
  verify before opening private record. Offline after reload cannot verify,
  so no account data is exposed; guest learning remains available separately.
  In an already verified live tab, a temporary transport outage may keep
  the same in-memory scope and durable pending edits, with a clear unsynced
  status, until reverified. Never flush without fresh same-identity verification
  and expected-user assertion on server requests.
- Recheck session before sync work and whenever account changes, page resumes
  or cross-tab auth change is signaled. Cancel in-flight requests and advance
  generation at logout or identity change; clear private view immediately.
  Use non-identifying cross-tab invalidation messages; no identity/payload.
  A tab must not continue to display or write account state after learning of
  auth invalidation. Account switch/expired or uncertain session: hide private
  data, preserve pending in its own record, require verification to resume.
  Do not auto-send A's changes during B's session.
- Offer pause/resume synchronization (local, per account/device). Pause does not
  delete cloud or device data. If pending work exists, give clear confirmation
  that it remains queued; resume requires fresh verification and reconciliation.
  Do not offer deletion/reset of remote learning data in this pilot.
  Do not silently move paused-account work into shared guest storage.

## B. Legacy data adapter and existing tools

Implement an explicit progress adapter for app.js and dashboard.js state,
lab-app.js completion, and any additional actual readers/writers discovered in
source. Existing guest path must behave as before. A verified opted-in account
gets its own progress view (confirmed + pending overlay) and its own local
score/navigation/started values; when activated for the first time do not
copy device legacy fields implicitly. Derive started from actual scoped
activity; do not confuse this with enrollment. When paused keep account view
separate and label not syncing; when unverified show device-only view without
mixing the private overlay. All writes target their original scope/generation,
including delayed scroll/pagehide handlers and device-local practice scores.
Read through scoped view for chapter tags, resume, lab status and chapter/lab
totals on course/dashboard. Wait for durable success before indicating local
save, re-render after successful state transaction, and report failed storage.
Use explicit adapter writes and scoped change events; no broad localStorage
monkey patch, no synthetic native storage-event dependency.

Analytics, exam history, planner, adaptive, notes, drafts, Studio and existing
backup/restore remain device-local/shared as in v2.18.0. For analytics engine
leave legacy inputs and backup/restore semantics intact; any display of legacy
chapter/lab values in those reports must say device-local and not account
progress. Account-only synced overview is separate. Other dashboard indicators
remain explicitly device-local (not all synchronized) and must not be summed
with cloud counts as an account metric. Inspect actual consumers and avoid
misleading mixed totals; no personal notes/code/upload. Keep unrelated tools
usable if backend is disabled, offline, or there is no verified account.
No unnecessary sync requests on unrelated pages, no polling per scroll;
bounded session checks on entry to scoped views/visibility and synchronization.

## C. Explicit old-device progress copy

Only after opt-in and verified identity, provide a preview of eligible legacy
chapter/lab flags from this browser and allow explicit selection/confirmation.
Warn that device data may belong to someone else and user should select only
their own progress. Never automatically import at login or upload unrelated
legacy keys/JSON. Validate done array (unique valid integers or explicitly
deduplicated valid flags; malformed values produce warning and no import of
corrupt source), literal passed strings, absent keys distinct from corruption.
Preview shows current remote completion and new marks, not raw contents.
GET fresh state, copy selected true flags only, apply CAS protocol. No import
of false/absence, no removal of remote completions, no automatic deletion
or rewriting original device data; repeated explicit copy is state-idempotent.
Do not label import successful until server acknowledgement/observed state;
offline import preview can work, but queue/confirmation needs verified valid
base and explicit action. Never mark imported based on an unverified response.

## D. Transport and UI

Extend existing auth-client.js and auth-bridge.cjs with fixed path, two
operations and strict canonical schema as specified in architecture.
Expected-user UUID is identity assertion, not authority; validate exactly
one canonical header and forward only for learning routes. Pass existing
mutation guard and session cookie, sanitize failures, preserve 409.
No token persistence or arbitrary endpoints. Browser fixtures must check
wire shape, size and absence of unapproved keys/headers.

Implement separate small module(s) for sync engine and adapter with testable
pure intent/reconciliation logic; isolate account-specific CSS. Preserve
build.cjs generated output and script order. Account page shows actual
availability, consent, current scope, chapter count /7, lab count /8,
last successful sync if known (local timestamp informational only),
pending count, retry, copy preview and pause/resume. Distinguish disabled,
unverified, device-only, checking, local pending, syncing, synced,
conflict/review and unavailable; do not invent metrics or claim security
beyond boundaries. Accessible statuses/feedback, keyboard, RTL and mobile.
No platform redesign, fake cloud mode, extra features or release/version edits.

## E. Acceptance checks (local, no real credentials)

1. Strict GET/PATCH validation; no unknown keys, ID override, query, malformed
   revision/arrays, duplicates, false lab, wrong methods, oversize or unsafe
   responses; status sanitization and correct expected-user assertion.
2. Opt-in never silently uploads; disabled/guest/outage preserve old learning;
   fresh cloud account starts truly empty only on valid GET; no stale flash.
3. Chapter mark/unmark and lab pass work at all entry points with correct scope;
   dashboard/course and chapter/lab status refresh after commits. Legacy data
   not overwritten by scoped actions; score/scroll are device-local.
4. Explicit selective import, copy not move, repeat safe, corrupt values, no
   unsupported payload, no erased remote flags.
5. Simulate two devices stale revisions; disjoint rebase; current no-op;
   lost acknowledgement; transport 503/429; retries bounded; new edit while
   waiting; transactional cache failures; offline queue and verified reload.
6. Cross-tab coordination; logout/user swap during pending request; cookie swap
   fails server guard; verify A and B independent; offline reload cannot see A;
   no raw identity/tokens in web storage, queue or logs; no misleading synced
   state after failure. Pause/resume preserves unsent data.
7. Device-local analytics backup/restore, existing exams, adaptive, planner,
   notebook and studio unchanged, no uncaught JS errors; offline learning
   stays usable. Arabic/English, desktop/mobile, original home animation,
   code editor LTR. Account export scope remains account-only.
8. Extend existing auth bridge/client tests and add dedicated
   tests/test_learning_sync.cjs and tests/test_learning_sync_ui.py (or agreed
   equivalent). Include account regression and all existing UI suites; CI
   must exercise both implementations. Test with isolated mock storage and
   browser contexts; no Google/Supabase secrets. Report exact commands/results.

## F. Handoff sequence

After Rayyan finishes Parts B/C and pushes the locally tested backend handoff,
Mahmoud starts frontend from that commit when available using a no-track
branch. Work is sequential, with a shared ChatGPT account; no simultaneous
work is required. Work against fixtures matching the exact API contract;
do not modify backend or migration files in frontend PR. Coordinate shared CI
files with Rayyan. Push frontend branch after tests/secret scan; PR into
feature/cloud-learning-sync. Rayyan reviews combined integration, performs
cloud backup/restore and approved migration, verifies two actual test accounts,
runs final tests, and handles version/tag only after approval.

## G. Frontend integration verification

The browser integration uses explicit scope tokens for chapter actions, the Java
lab worker, practice scores and debounced navigation. Account metadata stays
within the opaque IndexedDB record; legacy device records and analytics are
separate. A held edit or worker response cannot change a newly activated scope.
An auth transition invalidates other participating tabs using non-identifying
BroadcastChannel messages; unsupported coordination or corrupt account storage
blocks account writes. Unverified reloads display only the labelled device view.
The account copy form requires a fresh verified server read, explicit selected
true flags and server acknowledgement/observed state; no implicit migration.
Local navigation metadata uses best-effort debounced/visibility saves; browsers
can interrupt a pending write on abrupt close.

Frontend tests (isolated, without cloud credentials):
```
node --test tests/test_learning_sync.cjs tests/test_learning_sync_adapter.cjs
python tests/test_learning_sync_store.py
python tests/test_learning_sync_ui.py
python tests/test_account_ui.py
```
Run all existing Node and UI regression suites before the frontend PR. No
migration or capability/version changes are included in frontend integration.
