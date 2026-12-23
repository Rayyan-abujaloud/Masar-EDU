# Phase 05.4 — Student Profile Pro (candidate v2.18.0)

## B — Database foundation
Schema 3 adds `masar.student_profile_details`, keyed by the existing
student profile UUID. No existing profile or learning data is changed.
Rows are optional and are created lazily, not backfilled. All data is
private to the verified student. This change does not expose new APIs
or UI, enable production authentication, or migrate any local study data.

| Column | Optional value |
| --- | --- |
| university, major | Single-line text, 1–120 characters |
| bio, learning_goal | Single-line text, 1–500 characters each |
| academic_year | Integer 1–10 |
| programming_level | beginner, intermediate, advanced |
| weekly_goal_minutes | Integer 0–10080; minutes avoid fractional hour ambiguity |
| learning_format | reading, practice, visual, mixed |
| preferred_languages | Array of existing studio language IDs (up to 12); default empty |

Text fields and other optional scalars default to NULL; empty values
are represented as NULL. Later API validation will normalize text and
deduplicate language selections. The account identity, role and verified
email remain under the existing authentication contract. Timestamps are
database-managed. The runtime role may create only its own row with
user_id, read only its own details and update only the listed editable
fields. It cannot delete rows or rewrite identity/timestamps. A trusted
backend transaction establishes identity as in schema 2. A parent profile
deletion by an authorized administrator cascades to details.

UI settings (theme, language and notifications) retain their current
behavior. Preference management, actual enrollment, avatar storage,
session management, export and other account features require their
own reviewed implementation; no public profile or cloud progress
synchronization is enabled by this migration.

## Local approval gate
Do not run db:migrate against the cloud yet. In the application directory,
start only the disposable local db-test service, then from backend run:

    npm run lint
    npm run typecheck
    npm test
    npm run db:generate
    npm run test:db
    npm run db:restore:test

The integration test exercises the schema 2 → 3 upgrade when the local
database is below schema 3, preservation of the existing student row,
repeat migration, invalid values, and cross-account authorization.
The restore drill handles schema 1, 2 and 3. Old cloud schema 2 will not
pass the new schema 3 runtime readiness probe, intentionally. Do not
start the new backend against the old cloud schema for live use until
the reviewed backup, restore and migration procedure is complete.

## C1 — Academic details backend API

The existing /api/v1/auth/profile GET and PATCH remain unchanged.
New backend-only endpoints (the browser bridge is added separately):

- GET /api/v1/auth/profile/details — read or lazily create own details.
- PATCH /api/v1/auth/profile/details — partial update of editable fields.

Both require an authenticated, verified session. The caller supplies no
identity. PATCH requires the existing trusted Origin, JSON media type
and X-Masar-Auth header, as described in AUTHENTICATION-CONTRACT.md.
The request body is limited to 8192 bytes. Unknown fields, empty patches,
invalid enums and numeric coercion are rejected. Optional text is trimmed;
empty text becomes null. Raw text must fit the column length limit.
Preferred language IDs must match the studio catalog above; duplicates
are normalized, and an empty array clears the selection. Other nullable
fields can be cleared with null. An omitted field is unchanged.

Success response (all fields are always present):

    {
      "details": {
        "userId": "<verified UUID>",
        "university": null,
        "major": null,
        "bio": null,
        "learningGoal": null,
        "academicYear": null,
        "weeklyGoalMinutes": null,
        "programmingLevel": null,
        "learningFormat": null,
        "preferredLanguages": [],
        "createdAt": "<ISO timestamp>",
        "updatedAt": "<ISO timestamp>"
      }
    }

Identity and timestamps are read-only. The repository establishes the
transaction-local verified identity and creates a parent profile only
when missing; the existing basic profile is not overwritten.
Provider/database failures are sanitized (503). Missing/expired sessions
are rejected (401); invalid input returns 400; untrusted mutations 403.
No new browser calls or UI are enabled in C1. The bridge and typed browser
client must be implemented and independently validated before UI work.

## C2 — Browser transport

The local runner now forwards only GET and PATCH at
/api/v1/auth/profile/details, through the existing same-origin auth bridge.
The bridge filters cookies to the session cookie, applies the existing
mutation/origin guards, and limits academic JSON bodies to 8192 bytes
(the original routes retain their 1024-byte limit). The response is
validated and explicitly projected, never passed through blindly.
The bridge and browser use the same stateless academic data contract
from auth-client.js; the backend independently validates all writes.

Frontend integration (no automatic calls are made):

    const session = await MasarAuthClient.getSession();
    // Only use these operations when session.status === 'authenticated'.
    const details = await MasarAuthClient.getProfileDetails(session.user.id);
    const saved = await MasarAuthClient.updateProfileDetails(session.user.id, {
      university: 'Example University',
      weeklyGoalMinutes: 300
    });

The ID is used only to verify the response matches the verified session;
it is never sent in a query or body. Before rendering or applying a
response, the UI must also confirm it still belongs to the active
session and current request (especially across logout or account changes).
Do not persist account details in browser storage. A request failure is
not a confirmed guest session. Existing account and learning behavior
is unchanged; details are integrated by the upcoming UI work.

## D — Account management and preference boundaries

The existing session response is the source of verified email and
identity. The basic profile is the source of account role, creation and
update timestamps, display name, and saved profile locale. The profile
creation timestamp is not the Google account creation date.

`MasarAuthClient.exportAccountData(verifiedUserId)` reads the session,
basic profile and academic details, then revalidates the session.
It returns a sanitized JSON-ready object in format
`masar-student-account-v1` containing exportedAt, identity, profile,
and details. It rejects unavailable requests, identity changes and
logout initiated on the same client during export. No partial export is
returned. The browser UI must additionally discard results if its active
account/request has changed before initiating a download. This uses
existing read-or-create endpoints (which may initialize missing empty
profile rows) and is not an atomic database snapshot.
The export excludes cookies, tokens, provider metadata, device settings,
browser-local progress and all other students' data.

No public student-directory or sharing endpoint exists. Academic details
remain private. No deletion, all-device session revocation, notification
delivery or photo upload is implemented. Do not advertise these as
functional settings.

Preference ownership:
- Profile language belongs to the server-side basic profile.
- Study format, preferred languages, learning goal and weekly minutes
  belong to academic details.
- Interface language and text size are device-local; link to the
  existing /settings/ screen rather than duplicate their storage.
- Theme redesign, notification delivery preferences and user-selected
  study timezone are deferred until the corresponding experiences
  actually support those settings. Do not add fake switches or silent
  cloud persistence. No new migration is needed for this step.

See STUDENT-PROFILE-FRONTEND-README.md for the Phase 05.4 UI handoff.
