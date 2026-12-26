# Phase 05.5 — Cloud Learning Data & Synchronization

Status: Part A / proposed implementation contract, based on v2.18.0
(merge 8dd99a994b7cea92a5e701bb1f64ed7db247d616).
Candidate: v2.19.0; do not bump or tag until integration approval.
Integration branch: feature/cloud-learning-sync.
Frontend branch: feature/cloud-learning-sync-frontend (from Rayyan’s tested and pushed backend handoff commit).
This document is a design handoff; it does not enable synchronization, change storage,
run a migration, or deploy anything.

## 1. Scope and invariants

- First release slice: Java 1 chapter completion (7 flags) and lab completion
  (8 flags). A chapter can be marked complete or incomplete; a lab can be marked
  passed, not unpassed in this slice. These are self-reported learning progress,
  not verified grades, enrollment, credentials, or institutional records.
- Preserve guest/offline learning and existing content, UI, home animation,
  bilingual RTL/LTR and LTR code editors. Platform redesign and password
  authentication are separate future work. AI Educational Assistant is cancelled.
- No automatic bulk upload, no arbitrary JSON/document sync, no account
  inference from device data, no replication of authentication or profile details.
  Local progress is shared by people using the existing browser profile; do not
  assume its ownership. Cloud data is private to the verified account.
- Remote state is authoritative for the synced fields once enabled. Unsent
  intentional changes are a durable, explicitly labeled local overlay. No
  last-client-clock-wins, silent replacement, blanket union or deletion by absence.
- Google allowlist/development-only authentication remains unchanged. Cloud work
  requires approved development configuration; no production rollout in this phase.

## 2. Inventory and boundaries (v2.18.0 source)

| Storage / data | Current purpose and main consumers | Phase 05.5 treatment |
| --- | --- | --- |
| `java-campus-v1` | `app.js`: done, score, last, started; chapter toggles and navigation; dashboard, analytics | Only done flags sync; score (latest practice), last (path/scroll) and started stay local. Do not transmit the blob. |
| `masar-java-lab-1` through `masar-java-lab-8` | `lab-app.js` writes literal passed; app, dashboard and analytics read | Only literal passed status, no code or output; scoped readers/writers. |
| `masar-java-draft-1` through `masar-java-draft-8` | Lab code and input | Deferred; device-only, potentially personal. |
| `masar-advanced-exam-v1` | Exam history, practice, active attempts and coding receipts; advanced exam and analytics | Deferred; stable IDs, append semantics and grade provenance need their own contract. |
| `masar-analytics-events-v1`, `masar-mistakes-v1`, `masar-exam-traps-v1` | Analytics events, mistake/recovery and trap practice | Deferred; deduplicate by stable identities before any upload. |
| `masar-adaptive-learning-v1`, `masar-study-planner-v1` | Revisable sessions, adaptive decisions, study plans, focus and evidence | Deferred; preserve existing revision and evidence rules. |
| `masar-study-time-v1`, `masar-study-daily-v2` | Device totals/daily times | Deferred; totals overlap across stores/devices. Never sum snapshots. |
| `masar-lesson-workspace-v1`, `masar-notebook-v1`, `masar-studio-v1` | Notes, bookmarks, notebook items, projects/code | Deferred; review privacy and opt-in for personal content separately. |
| `masar-interface-language-v1`, `masar-text-size-v1`, `masar-sidebar-compact-v2`, `masar-java-bank-selection-v1`, `masar-unified-bank-v1`, `masar-course-notices-read-v1` | UI/device settings, selections, notices | Device-only; do not sync. |
| Analytics backup/restore | Existing analytics-engine.js enumerates legacy keys and validates backups | Remains an explicitly device-local backup/restore. Never send backup payload to this API or restore into account cloud progress by implication. |
| Account/profile export | Existing account-only JSON, verified identity + approved profile fields | Unchanged, not a learning backup, no learning sync data or tokens added by this pilot. |

Inventory describes the relevant key families, not an allowlist of things to upload.
Only the two first-row field sets are eligible. Audit every read/write in the
actual code before implementing (including app.js practice scoring, dashboard.js,
lab-app.js, analytics-engine.js, storage events, pageshow/BFCache and pagehide).
Do not globally wrap or replace localStorage.

## 3. Server and database (Rayyan)

Add only ordered migration `0004_student_learning_progress.sql`;
retain 0001–0003 byte-for-byte and their immutable hashes. Proposed model:

- `masar.student_learning_progress`: user_id UUID primary key referencing
  student_profiles(user_id), ON DELETE CASCADE; revision integer NOT NULL DEFAULT 0
  CHECK 0..2147483647; completed_chapters_mask smallint NOT NULL DEFAULT 0
  CHECK 0..127; passed_labs_mask smallint NOT NULL DEFAULT 0 CHECK 0..255;
  created_at and updated_at timestamptz NOT NULL DEFAULT now().
- Bit n-1 corresponds to item n; masks are server internals only. This fixed-size
  representation bounds storage and avoids duplicate/malformed element values.
  API projects sorted arrays of IDs. Changing course size requires a new contract
  and migrated representation; do not reinterpret existing bits.
- RLS enabled; policies SELECT/INSERT/UPDATE only, scoped using the same
  transaction-local masar.user_id pattern as profile-details-repository.ts.
  Runtime role is restricted and not owner/BYPASSRLS. Revoke PUBLIC and direct
  anon/authenticated/service_role table grants; verify no inherited grants.
  Runtime role SELECT only on own row, INSERT(user_id), UPDATE(revision,
  completed_chapters_mask, passed_labs_mask); no DELETE, TRUNCATE, identity
  changes or manual timestamps. Reuse audited timestamp trigger.
- Verified identity comes only from auth service; normalize UUID lower-case and
  set transaction-local identity in every repository transaction. Parameterized
  SQL only. No raw DB error, header, token, cookie, identity or payload logging.
- GET missing row returns canonical empty snapshot revision 0; no implicit
  writes/parent creation. PATCH may create parent and progress row only on
  actual state change in one transaction. Lock row or use atomic CAS; concurrent
  first creation must be safe. If no-op and expected revision matches, return
  current snapshot without changing revision or timestamp. Any mismatch returns
  conflict without writes, including stale no-op. Roll back partial failures.
  Increment revision exactly once for non-no-op batch. Reject overflow safely
  without wraps. An absent row and a persisted empty row are both valid states;
  do not reset revision when all chapters become incomplete.
- Update Drizzle schema, runtime wiring, expected schema revision, migration tests,
  disposable DB integration, restore drill for schema 4 (also support schema
  2/3 backup checks), contracts and CI. Verify catalog remains 1 course,
  7 chapters and 26 concepts. No cloud migrations before local tests and
  pre-migration scoped backup plus disposable restore verification.

## 4. Shared API v1 (freeze before independent implementation)

Fixed same-origin browser/bridge and backend path:
`/api/v1/auth/learning/progress` (within current session-cookie path).
Only GET and PATCH. No query parameters, alternate paths, arbitrary fields
or body identity. GET has no body. Both require one
`X-Masar-Expected-User: <canonical lower-case verified UUID>` from current
in-memory authenticated session. PATCH additionally requires existing trusted
Origin, `X-Masar-Auth: 1` and JSON Content-Type. No cross-origin access.

**Identity assertion, not authorization:** server compares this header with
its independently cookie/provider-verified identity before any repository
access. It must never select an identity from the header. This protects against
a different account's cookie replacing the current one between session check
and queued PATCH. Missing/malformed/duplicate expected-user header is invalid;
a valid but mismatching assertion is forbidden. Bridge forwards ONLY this fixed
approved header for these new routes, not on unrelated routes; never log it or
store identity in web storage. Existing auth routes remain unchanged.

GET 200 and PATCH 200 return the same full canonical projection (exact keys):

```json
{
  "version": 1,
  "userId": "11111111-1111-4111-8111-111111111111",
  "revision": 4,
  "completedChapters": [1, 3],
  "passedLabs": [2]
}
```

userId is the verified UUID returned in memory only, checked against the
asserted identity. Empty snapshot: revision 0 and both arrays empty.
Revision is an integer in 0..2147483647. Arrays are ascending, unique,
integer IDs within 1..7 and 1..8 respectively. No timestamps, email, profile,
raw masks or extra response fields. Valid synchronized empty progress is not
equivalent to unavailable progress.

PATCH body (maximum 4096 UTF-8 bytes, enforce at bridge and backend):

```json
{
  "baseRevision": 4,
  "changes": [
    {"kind": "chapter", "number": 3, "completed": false},
    {"kind": "lab", "number": 4, "completed": true}
  ]
}
```

Exactly baseRevision and changes. At least one and at most 15 changes,
each with exactly kind, number, completed; distinct (kind, number). Strict
integers, no coercion, boolean only, no null/unknown values. Chapter 1..7
may choose true/false; lab 1..8 only true. Reject any invalid entry or duplicate
as a whole before mutation; do not strip extra fields. Revision same bounds
as response. Ordering not significant. Apply explicit intended values, not
toggle commands. On success return snapshot with revision 5, chapters [1],
labs [2,4] for this example. Only change fields addressed by patch.

Use existing safe error envelope {error:{code,message,requestId}} and sanitized
status mapping, no progress/identity on errors. 400 invalid request; 401
missing/invalid session; 403 forbidden origin/guard or identity mismatch;
405 unsupported method; 409 CONFLICT revision mismatch; 413 oversized;
415 non-JSON PATCH; 429 throttled; 503 disabled/unavailable required service
or schema; unexpected errors sanitized via existing error handler. Bridge
must preserve 409 (add fixed mapping, currently absent), 401, 403, 429, 503
and enforce strict bounded JSON projection. 409 is never a guest/empty
state. Client obtains fresh GET after conflict, not payload from error.
Responses no-store. Keep existing timeout, cookie filtering, route allowlist
and logout behavior. Extend API docs without exposing private values.

Browser API on existing window.MasarAuthClient:
`getLearningProgress(id)` and `updateLearningProgress(id, patch)`.
Validate ID, request and response strictly; use verified ID in memory only,
not URL, arbitrary caller data, cached identity or hidden form. No public
generic fetch/new direct provider dependency. Support isolated fixtures; no
mock/dummy path in shipped UI. Both client and bridge independently validate
bounded shape; backend remains final authority.

## 5. Synchronization protocol and recovery

Snapshot CAS (compare-and-swap) serializes updates per account; client never
uses a clock to decide which account's progress wins. Local pending is
explicit per-item intent, with original confirmed base value (and base snapshot
revision), desired value and a local generation. Coalesce repeated changes
to the same item; a new action while PATCH is in flight must not be cleared
by the old acknowledgement. At most 15 pending keys. Store confirmed
snapshot + pending + local opt-in atomically before saying saved locally.
Send only pending changes and the last confirmed baseRevision. No empty PATCH.

- One in-flight PATCH per account writer. Confirm response identity, generation,
  revision and desired applied keys. Atomically update confirmed state and
  remove only the exact acknowledged intents; retain newer revisions of intent.
  Never overwrite an account's pending records with a stale GET.
- On lost response/timeout, 409 or malformed response, do not blindly replay
  or report success. Reverify same identity and GET authoritative snapshot.
  If remote already equals a submitted desired value, that intent is observed
  satisfied (not proof of which writer applied it); clear only exact matching
  intent. For other intents, rebase only when remote equals original base
  value. Retry once with the newest revision after comparing all affected keys;
  bounded retries and further conflicts trigger explicit refresh/review.
  Remote changes to unrelated items are preserved. Do not apply a full
  local snapshot over the server.
- A binary flag can only be base or desired at the point of comparison.
  Intermediate remote transitions that end at the same value are not
  distinguishable; this is a final-state comparison, not a history/audit log.
  If the local base is missing/corrupt or mismatched epoch/version, stop
  automatic replay and require review; never guess. Repeated races stop
  and require explicit retry, not silent background loops.
- Network/rate-limit/503: keep durable pending, display unsynced, use bounded
  backoff and manual retry; do not treat as empty or guest. Authentication
  error/identity mismatch: stop, hide account view, retain that account's
  pending changes, require fresh verification. Invalid permanent mutation:
  stop and surface review, not repeated retries.
- No stale completion following logout, identity change, route disposal or
  unverified BFCache restore. An already accepted old-account server write
  may complete; must never display it or dispatch it as the new account.
  No claim that aborting the HTTP request rolls back a server commit.

Examples / test vectors (conceptual, not executed tests):
1. A and B devices both read rev 0. A marks chapter 1 -> rev 1. B passes
   lab 2 with rev 0 -> 409; fresh GET rev 1; disjoint rebase -> rev 2,
   chapters [1], labs [2].
2. Mark chapter 1 false at rev 2 -> rev 3, chapters [], labs [2].
   A stale unrelated lab 3 patch rebases without restoring chapter 1.
3. Lost response to mark chapter 4 true at rev 3; GET rev 4 has chapter 4,
   so observed satisfied, no duplicate update. If GET remains rev 3 and
   base is unchanged, one safe CAS retry is allowed.
4. Stale no-op still 409; current-revision no-op leaves revision unchanged.
5. User logs out with pending A writes, B signs in: B's snapshot never
   includes A's pending state; cookie swap with A's asserted header -> 403
   before DB access; A's queue can resume only after A is verified again.
6. Legacy contains chapters [1,3], lab 2. Cloud has chapter [5], lab 4.
   User explicitly selects chapter 1 and lab 2 to copy; resulting state
   [1,5], [2,4], no deletion, chapter 3 stays on device.
7. Fresh guest has no cloud calls/auto upload; account with sync not enabled
   sees existing device-only behavior. Reload offline cannot reveal account
   cache without current verification; no false synced indicator.

## 6. Integration and release gates

Rayyan: DB model/migration and API/repository, auth assertion, RLS and
permission checks, local migration/concurrency tests and restore drill.
Mahmoud: browser state and sync transport, bridge, adapter, legacy preview,
account status UI and mock/isolated browser tests; follow frontend handoff.
The agreed Part A contract is shared, but work is sequential: Rayyan
completes and tests Parts B/C, commits and pushes the backend handoff; Mahmoud
starts Part D/E from that commit when available. They do not need simultaneous
ChatGPT access or parallel work. Coordinate any shared test/workflow/build
edits before merging. Frontend PR targets feature/cloud-learning-sync, not main.
Rayyan integrates and verifies actual two-account/two-browser behavior against
approved development services, including lost response, cookie swap and
reload/offline, after local tests. Keep cloudSync false while only architecture,
DB or disconnected UI exists; enable this capability only when actual
integrated pilot is configured/usable, with scope explicitly communicated.
Do not advertise full learning sync or production authentication.
Only after combined regression suite, local and cloud RLS/ACL verification,
backup/restore, secret scan, manual approval and CI success: prepare release
notes/version, PR to main, wait for checks, then annotated v2.19.0 tag.
