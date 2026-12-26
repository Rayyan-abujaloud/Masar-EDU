# Masar EDU v2.19.0

## Phase 05.5 - Cloud Learning Sync Pro

### Features
- Optional account-scoped synchronization of seven Java chapter completion
  flags and eight lab pass flags.
- Verified account identity; no automatic upload of device progress.
- Explicit selective copy, pause/resume and manual synchronization.
- Durable account-scoped pending changes in IndexedDB, bounded conflict
  recovery and cross-tab coordination.
- Arabic/English status, pending count and last successful server check.
- Guest and unverified sessions retain separate device-local learning.

### Backend and database
- Schema 4, additive migration 0004 and restricted runtime role.
- RLS and effective grants isolate learning progress; revision-based
  authenticated GET/PATCH contract.
- Pre-migration scoped cloud backup and disposable restore verified.
- Cloud migration applied once, repeat was a no-op; runtime readiness
  and verified TLS checked. Existing catalog retained.
- System health reports the scoped sync pilot as available only when
  authentication and the learning repository are configured and the
  application and database are ready; this is not a per-session guarantee.

### Validation before release preparation
- 91 backend tests and 97 frontend Node tests passed.
- All ten UI regression suites passed, including cross-tab account
  switching, pending recovery and native IndexedDB transactions.
- Local PostgreSQL integration and restore drill passed.
- Developer confirmed real Google account synchronization across normal
  and private browser sessions, guest separation and account isolation.
- Release-update tests, final CI and release approval are still required.

### Scope
- Only Java chapter completion and lab pass flags are synchronized.
  Grades, notes, code, exam history, study time, detailed analytics and
  other learning records are not uploaded by this feature.
- Account-local and legacy device data remain distinct. IndexedDB data
  is not encrypted against someone with access to the browser profile.
- Google authentication remains allowlisted and development-only.
- No production deployment; platform redesign and email/password
  onboarding are future work. AI Educational Assistant is excluded.
