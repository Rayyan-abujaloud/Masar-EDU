# Masar EDU v2.17.0

## Authentication & Student Account Pro

Phase 05.3 - Release Candidate

### Backend
- Google OAuth through Supabase Auth with server-side PKCE.
- Protected development sessions and verified student identity.
- Secure student profile creation, retrieval and updates.
- Restricted database permissions and student-profile isolation.
- Authentication bridge with validated requests and responses.

### Frontend
- Dedicated authentication client and account UI modules.
- Responsive student identity and profile cards.
- Display name and profile language editing.
- Validation, character counter and unsaved-change tracking.
- Discard changes, retry and safe error feedback.
- Duplicate OAuth request protection.
- Session restoration and uncertain logout handling.
- Arabic, English, RTL and LTR support.

### Quality Assurance
- 69 backend tests passed.
- 69 frontend and bridge regression tests passed.
- Seven isolated browser UI regression suites passed.
- Backend health and recovery browser test passed.
- Local PostgreSQL integration and restore drill passed.
- Local dependency audit found no reported vulnerabilities.
- Local secret scan found no sensitive value or pattern matches.

### Scope
- Authentication remains development-only.
- Google OAuth uses explicitly allowed test accounts.
- Learning progress remains browser-local.
- Cloud learning-data synchronization is not implemented.
- Production deployment requires separate security review.

### Release Status
Local validation completed.
Remote CI, merge into main and release tag pending.
