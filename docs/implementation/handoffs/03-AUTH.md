# Handoff — 03 Auth and account security

Built on `main`, on top of the existing in-house sessions. **No migration, dependency or env name was added.**

## 1. What was built

| Feature | Where |
|---|---|
| Email confirmation, sent after sign-up | `account-recovery-service.ts`, `/verify-email` |
| Forgotten and reset password | `account-recovery-service.ts`, `/forgot-password`, `/reset-password` |
| Change password, list and end sessions, edit profile | `auth-service.ts`, `account-security-service.ts` (APIs only) |
| First super admin | `npm run admin:create` (`scripts/create-admin.ts`) |
| Page guard for `/admin/**` | `requirePagePermission` in `current-user.ts` |
| Rate limits shared by every server instance (ADR D20) | `postgres-rate-limit-store.ts`, using the existing `rate_limit_counters` table |

Existing problems fixed:
- A wrong password at sign-in said "You must be signed in to do that."
- "Forgot password?" linked to a page that did not exist.
- Parallel wrong guesses could slip past the account lockout, or clear it.
- One machine could try unlimited accounts, because the sign-in limit was per address *and* email.
- `/.//evil.com` passed the redirect check.

## 2. APIs

All use `defineRoute`. "Session" means a signed-out caller gets a 401.

| Method | Path | Access | Answer |
|---|---|---|---|
| POST | `/api/auth/forgot-password` | public | always 202 |
| POST | `/api/auth/reset-password` | emailed token | 204; 400 if expired or used |
| POST | `/api/auth/verify-email` | emailed token | 204; 400 if expired |
| POST | `/api/auth/verify-email/resend` | session | 204 |
| POST | `/api/auth/change-password` | session | 204; 422 on `currentPassword` |
| GET, DELETE | `/api/auth/sessions` | session | list; end all others |
| DELETE | `/api/auth/sessions/[id]` | session | 204; 404 if not yours |
| GET, PATCH | `/api/me/profile` | session | `AccountProfile`; name and phone are editable |

Behaviour to rely on:
- Reset links last 30 minutes, confirmation links 24 hours. Each works once, and a new link replaces the old.
- Changing or resetting a password ends every session. A change signs the current device back in.
- Accounts work before the email is confirmed. Requiring it would lock everyone out until SES exists.
- Tokens travel in the link's `#fragment`, which keeps them out of server logs and analytics.

## 3. Tests

- `src/test/auth-flows.test.ts`: 17 tests through the real routes on PGlite.
- `src/lib/validation/auth.test.ts`: redirect and password rules.
- `src/test/architecture.test.ts`: new guards fail the build if an `/admin` or signed-in page has no access check.

Five rules were broken on purpose to check that the tests notice.

## 4. Manual QA

1. Run `npm run admin:create`, then sign in with that account.
2. Sign up in development. The confirmation link is printed in the server log.
3. Use "Forgot password?". The link is in the log again. Reset, and check that other browsers are signed out.

`.env.local` currently names the `production` Neon branch, so these steps create real rows there.

## 5. Remaining work and requests

- **06 Notifications:** build the SES provider. Until then no reset or confirmation email is delivered, and
  in production `EMAIL_PROVIDER` must be set.
- **05 User:** build `/account/settings` on the APIs above, and prompt users whose `emailVerified` is false.
- **04 Admin:** call `requirePagePermission('admin:access', path)` in every page.
- **Data:** add `sessions.persistent` with the next migration.
- **Known limit:** signing up with a registered address is refused, which reveals that it is registered. Fixing
  that means confirming the email before the first sign-in, which needs SES.

## 6. Existing UI

Sign-in and sign-up are unchanged apart from the "Forgot password?" link. The three new pages use the same layout.
