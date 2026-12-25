# Phase 05.4 — Student Profile Pro: frontend integration handoff

Target release: v2.18.0 (candidate)
Base branch: feature/student-profile
Proposed frontend branch: feature/student-profile-frontend
Pull request target: feature/student-profile (not main).

## Goal

Extend the existing account center, without rebuilding authentication
or learning tools. Keep the current visual system and isolate any
new account-specific CSS. Platform-wide redesign is a later project.
Use Arabic and English, mobile and desktop, RTL and LTR. Account
variables and IDs must not be stored in localStorage/sessionStorage.

## API contract

Use the existing window.MasarAuthClient only:

- getSession() returns authenticated/guest/disabled or throws.
- getProfile(id) and updateProfile(id, patch) remain unchanged.
- getProfileDetails(id) and updateProfileDetails(id, patch) are the new
  academic operations; see backend/STUDENT-PROFILE-CONTRACT.md.
- exportAccountData(id) returns a JSON-ready account-only export.
- logout() retains its existing behavior.

Read id from a verified authenticated session, not from URL/query, form
inputs or a local cache. Keep a request generation counter in the UI;
ignore stale completions after logout, navigation or identity change.
Never render raw HTML from user-controlled fields.
No new requests on unrelated learning pages.

## Account center sections

1. Identity: verified email, display name, student role, profile creation
   date, logout; a local initials avatar (do not load an arbitrary
   provider image or implement an upload flow).
2. Personal profile: existing display name and profile locale, optional
   university, major, academic year and bio. Use the basic and academic
   endpoints separately with independent save state and truthful feedback.
3. Academic preferences: self-reported programming level, preferred
   studio languages, optional learning goal, weekly study goal in hours
   and minutes (persist integer minutes), and learning format. Distinguish
   unset (null) from an explicit zero-minute goal; allow clear.
   No enrollment claims or personalization engine changes.
4. Account overview: display profile completion as a count of populated
   optional fields, not an eligibility requirement. Proposed denominator
   is displayName plus the nine academic fields (10 total). A non-empty
   string, valid non-null scalar (including zero) or non-empty array
   counts as populated. Do not count verified email or default locale.
   Show current local learning summary only if read from existing data
   engine; label it device-local and shared across accounts. Link to the
   existing progress page for the full dashboard. Never invent metrics.
5. Preferences: link to existing interface settings (language and text
   size), distinguish profile locale and device-local interface controls.
   No unsupported theme, study timezone or email notification switches.
6. Privacy & account: explain profile privacy and current session, offer
   explicit JSON export with clear scope. On user click, verify current
   identity, call exportAccountData, recheck active UI generation, then
   create a download from JSON.stringify(data,null,2) with the fixed
   filename masar-student-account.json. Revoke object URLs after use.
   Disable repeat actions and show useful retry/error feedback. The export
   has personal information: don't auto-download on page load or sign-in.
   No public profile, account deletion or remote-session management UI.

## Acceptance tests

Extend tests/test_account_ui.py (isolated mocked routes, no Google
credentials or Supabase secrets):
- All original session, login, profile save, retry and logout checks.
- Academic optional/empty values; null clearing, zero goal and duplicate
  language normalization; input boundaries, Arabic text and mobile layout.
- Separate save feedback, draft on failed save, no hidden reversion.
- Ignore pending responses after logout/identity change.
- Export user-initiated only, correct account-only fields; no token
  leakage, no study data and no download if session changes or request fails.
- Guest, disabled, unavailable states display truthfully. No mock/demo
  behavior shipped in normal pages. Offline learning remains usable.
- Existing theme/layout, home animation, LTR code editors unchanged.

Nothing should be deployed or migrated against Supabase by frontend
development. Use isolated tests first. After review, Rayyan handles the
approved cloud backup/restore and migration, real-account testing,
combined regression checks and final release.
