# Project RPL Backend

Express API using ES modules.

## Setup

```bash
npm install
```

Copy `.env.example` to `.env` and provide values for:

- `DATABASE_URL`
- `JWT_ACCESS_SECRET`
- `JWT_REFRESH_SECRET`

JWT secrets should be generated independently. The database password and JWT
secrets must not be committed.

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
- `POST /api/auth/login` - login
- `POST /api/auth/refresh` - refresh tokens
- `GET /api/users/me` - current profile
- `PATCH /api/users/me` - update name
- `GET /api/assessments/questions` - assessment questions
- `POST /api/assessments` - submit an assessment
- `GET /api/assessments` - assessment history
- `GET /api/assessments/:id` - assessment detail
- `POST /api/url-checks` - create a URL check
- `GET /api/url-checks` - URL check history
- `GET /api/url-checks/:id` - URL check detail

The default server port is `3000`. CORS allows the frontend origin configured
with `FRONTEND_URL`, defaulting to `http://localhost:5173`.
The server checks the Supabase PostgreSQL connection before listening and
prints a success message only after the check succeeds.
