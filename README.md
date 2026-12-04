# Project RPL Backend

Express API using ES modules.

## Setup

Use Node.js 18 or newer (the email sender uses the built-in `fetch` API).

```bash
npm install
```

Copy `.env.example` to `.env` and provide values for:

- `DATABASE_URL`
- `JWT_ACCESS_SECRET`
- `JWT_REFRESH_SECRET`

JWT secrets should be generated independently. The database password and JWT
secrets must not be committed.

Email verification is optional until enabled. Set `RESEND_API_KEY` and
`EMAIL_FROM` (a sender address verified with Resend) to send OTP emails.
Without them, the backend still starts, but register/resend OTP requests return
a clear configuration error. Completed assessment reports are also sent to the
account email with a PDF attachment when Resend is configured. If report email
delivery fails, the assessment is still saved and the API response reports the
email status.

Copy `.env.example` to `.env`, then replace `YOUR_DATABASE_PASSWORD` in
`DATABASE_URL` with the Supabase database password. Keep `.env` private and do
not commit it. If the password contains reserved URL characters, URL-encode
them before using them in the connection string.

## Run

```bash
npm run dev
```

Nodemon restarts the server when source files change. Use `npm start` for a
regular Node.js start.

## Endpoints

- `GET /` - API welcome message
- `GET /api/health` - health check
- `POST /api/auth/register` - register a user
- `POST /api/auth/verify-email` - verify an email using its 6-digit code
- `POST /api/auth/resend-otp` - send a replacement verification code
- `POST /api/auth/login` - login
- `POST /api/auth/refresh` - refresh tokens
- `GET /api/users/me` - current profile
- `PATCH /api/users/me` - update name
- `GET /api/assessments/questions` - assessment questions
- `POST /api/assessments` - submit an assessment
- `GET /api/assessments` - assessment history
- `GET /api/assessments/:id` - assessment detail
- `GET /api/assessments/:id/pdf` - assessment report PDF for the owning user
- `POST /api/url-checks` - create a URL check
- `GET /api/url-checks` - URL check history
- `GET /api/url-checks/:id` - URL check detail
- `GET /api/admin/overview` - admin dashboard metrics
- `GET /api/admin/users` - registered user list
- `GET /api/admin/users/:id/assessments` - a user's assessment history
- `GET`, `POST /api/admin/questions` - list and create assessment questions
- `PATCH`, `DELETE /api/admin/questions/:id` - update or delete a question
- `GET`, `POST /api/admin/recommendations` - list and create recommendations
- `PATCH`, `DELETE /api/admin/recommendations/:id` - update or delete a recommendation
- `GET /api/admin/audit-logs` - administrator activity history

Every `/api/admin/*` endpoint requires a valid access token for a user whose
current database role is `admin`. Apply
`migrations/003_admin_audit_log.sql` in the Supabase SQL Editor to enable the
audit history before using the admin pages. Admin seed accounts are marked as
email-verified when created (or when an existing seeded admin starts the
backend); normal users are not promoted or altered.

URL checks are submitted to PhishTank by the backend. Apply
`migrations/002_url_check_phishtank.sql` manually in Supabase SQL Editor before
using this feature. `PHISHTANK_API_URL` defaults to the official HTTPS endpoint;
`PHISHTANK_API_KEY` is optional, but PhishTank applies lower request limits
without an application key. Neither setting is required for backend startup.
URL checks are limited to 10 attempts per authenticated user per 15 minutes.
Request an application key from
<https://www.phishtank.org/api_register.php> and put it only in the backend
environment as `PHISHTANK_API_KEY`; never add it to frontend configuration.

The default server port is `3000`. CORS allows the frontend origin configured
with `FRONTEND_URL`, defaulting to `http://localhost:5173`.
The server checks the Supabase PostgreSQL connection before listening and
prints a success message only after the check succeeds.

Registration is limited to Gmail addresses. New accounts must verify their
email before login. Review and apply
`migrations/001_email_otp_verification.sql` manually in the Supabase SQL Editor
before deploying this flow; the migration preserves existing users as verified.
