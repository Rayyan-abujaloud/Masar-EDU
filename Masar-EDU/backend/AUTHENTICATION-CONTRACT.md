# Masar EDU Authentication Contract

## Release

Phase: 05.3
Target release: v2.17.0
Backend branch: feature/authentication
Frontend branch: feature/authentication-frontend

Status: Backend implemented and locally validated.
Frontend integration and final release approval pending.

## Scope

- Google OAuth through Supabase Auth.
- Server-side PKCE exchange.
- Local guest mode.
- Verified student identity.
- Persistent student profiles.
- Arabic and English support.
- No email/password, SMS or OTP.
- No cloud synchronization of learning records.

Authentication is development-only in this release.
Production deployment requires HTTPS, additional security
review and production-specific configuration.

## Origins

Frontend:
http://127.0.0.1:5500

Backend:
http://127.0.0.1:3001

The frontend must use same-origin relative API paths.
Do not connect directly to the database or Supabase Auth.

## API Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| POST | /api/v1/auth/google/start | Start Google OAuth |
| GET | /api/v1/auth/callback | Complete OAuth exchange |
| GET | /api/v1/auth/session | Read verified session |
| POST | /api/v1/auth/logout | End application session |
| GET | /api/v1/auth/profile | Read or create own profile |
| PATCH | /api/v1/auth/profile | Update own profile |

All mutation requests require:

- Exact frontend Origin.
- Content-Type: application/json.
- X-Masar-Auth: 1.
- Same-origin credentials.

## Google Sign-In

POST /api/v1/auth/google/start

Request body:

    {}

Successful response:

    {
      "authorizationUrl": "<approved Supabase OAuth URL>"
    }

Navigate the browser to the returned authorization URL.

The backend callback redirects only to:

    /account/?auth=success
    /account/?auth=error

Do not treat the callback query string as proof of login.
Always verify the actual session endpoint after returning.

## Session

GET /api/v1/auth/session

Possible successful responses:

    {"status":"disabled"}

    {"status":"guest"}

    {
      "status":"authenticated",
      "user":{
        "id":"<verified UUID>",
        "email":"<verified email>"
      }
    }

Network failures and HTTP 503 are unknown or unavailable
states, not confirmed guest sessions.

Session identifiers use HttpOnly cookies.
Provider tokens remain server-side.

Development sessions are temporary and non-persistent across
backend restarts.

Absolute session lifetime: 8 hours.
Inactivity limit: 30 minutes.
OAuth attempt lifetime: 5 minutes.

## Student Profile

GET /api/v1/auth/profile

Requires an authenticated session and an available database.

Creates the student's profile automatically if missing.
Repeated requests return the existing profile.

Successful response:

    {
      "profile":{
        "userId":"<verified UUID>",
        "displayName":"",
        "locale":"ar",
        "role":"student",
        "createdAt":"<ISO timestamp>",
        "updatedAt":"<ISO timestamp>"
      }
    }

The UUID is determined by the verified backend identity,
never by the browser.

The expected initial display name is empty.
Use a localized student label until a name is saved.

## Update Profile

PATCH /api/v1/auth/profile

Example request body:

    {
      "displayName":"Student Name",
      "locale":"en"
    }

Both fields are optional individually, but the request
must include at least one supported field.

Rules:

- Display name: up to 80 characters.
- Leading and trailing spaces are trimmed.
- Locale: ar or en only.
- Empty display name is allowed.
- Role, user ID, email and timestamps are read-only.

The successful response contains the updated profile.

## Logout

POST /api/v1/auth/logout

Request body:

    {}

Typical response:

    {
      "status":"guest",
      "revocation":"confirmed"
    }

Revocation may be confirmed, unconfirmed or not_applicable.

Local access is removed even if upstream revocation fails.
Clear displayed account data immediately and verify session
state when the result is uncertain.

## HTTP Errors

- 400: Invalid request or unsupported fields.
- 401: Authentication required or expired session.
- 403: Untrusted origin or forbidden request.
- 405: Unsupported method.
- 415: Unsupported content type.
- 429: Rate limited; allow retry later.
- 503: Backend, authentication or database unavailable.

Do not expose raw provider or database errors to users.

## Frontend Requirements

- Keep the existing Masar EDU visual identity.
- Preserve the main dashboard animation.
- Implement accessible Google sign-in and sign-out.
- Show guest, authenticated, disabled and unavailable states.
- Display verified email only when authenticated.
- Provide a profile editor for display name and locale.
- Keep account role read-only.
- Confirm successful profile updates.
- Preserve Arabic, English, RTL and LTR layouts.
- Preserve all existing educational behavior and storage.
- Disable duplicated submissions while requests are pending.
- Check session on account entry and relevant tab restoration.
- Avoid excessive session polling across platform pages.
- Render user-controlled strings as text, not raw HTML.

## Security Boundaries

- No provider tokens in localStorage or sessionStorage.
- No privileged keys in frontend code or committed files.
- No direct database calls from the browser.
- No arbitrary user ID or role assignment.
- No cloud learning-data writes in this phase.
- No automatic import of existing local learning data.
- Local learning remains available during authentication outages.

The existing learning data remains browser-local and is not
isolated or synchronized per Google account in this phase.

## Developer Startup

Use a locally configured .env.auth file.
The example file contains no real credentials.

Google OAuth must remain in the approved development testing
configuration, with explicitly allowed test accounts.

From the backend directory:

    npm ci
    npm run build
    node --env-file=.env.runtime --env-file=.env.auth build/server.js

Use port 3001 and loopback binding.

From the Masar-EDU application directory:

    node runner.cjs

Open:

    http://127.0.0.1:5500/account/

The database runtime configuration must use the restricted
runtime role and Schema Version 2.

Never share actual .env files in GitHub, screenshots or chat.

## Backend Validation

- Google sign-in and sign-out tested with a real account.
- Student profile creation, update and later retrieval tested.
- PostgreSQL migration and RLS integration passed locally.
- Schema 1 and Schema 2 restore drills passed.
- Supabase upgraded to Schema Version 2.
- Cloud profile permissions and public-role isolation verified.
- Educational catalog preserved.

Final CI, frontend browser regression, accessibility review
and combined release approval remain pending.

## Integration Process

Frontend work starts from feature/authentication.

Frontend pull request target:

    feature/authentication

After combined review and testing, propose merging the
completed feature branch into main.

Do not create the v2.17.0 release tag before final approval.
