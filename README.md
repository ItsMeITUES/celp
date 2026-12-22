# CELP prototype

## Run locally

1. Start Docker Desktop.
2. From `E:\celp`, create the local environment file and start PostgreSQL:

```powershell
Copy-Item .env.example .env
docker compose up -d
```

3. Start the API and frontend in separate terminals:

```powershell
npm.cmd run server
```

```powershell
npm.cmd run dev
```

Open the Vite URL printed in the second terminal. The API creates account and contest tables and seeds six sample questions plus three sample contests.

## Contest access and host permissions

- Each contest can optionally have its own password. The password is hashed before storage and is checked by the server when a participant joins.
- Contest creation requires a signed-in account with host permission. The private `CONTEST_HOST_CODE` is used in the Contests tab once to activate that permission for an account; it is not requested on each contest creation.
- After the first intended host claims permission, remove `CONTEST_HOST_CODE` from the deployment environment to stop further accounts from claiming host access. Existing host permissions remain stored in PostgreSQL.
- The organizer can choose either an on-join timer or a fixed start time.

## Prepare a single-container deployment

The Docker image builds the Vite app and serves static files and the API from the same origin. PostgreSQL stays separate. For local container validation, start Docker Desktop and run:

```powershell
docker compose --profile production up --build
```

Then open `http://localhost:3001`. For a hosting provider, set `DATABASE_URL` and a private `CONTEST_HOST_CODE`. Do not use the sample local database password in a public deployment.

## Deploy on Render

The root `render.yaml` is a Render Blueprint for the Docker web service and PostgreSQL database. Push this repository to GitHub, then in Render choose **New → Blueprint**, select the repository, and enter a private `CONTEST_HOST_CODE`. Render sets `DATABASE_URL` from the database resource and checks `/api/health`. The free database expires after 30 days and the free web service can sleep while idle.

## API

- `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`, `POST /api/auth/logout`
- `POST /api/auth/claim-host`
- `GET /api/contests`
- `POST /api/contests`
- `GET /api/contests/:id`
- `POST /api/contests/:id/join`
- `GET /api/contests/:id/session`
- `POST /api/contests/:id/submissions`
- `GET /api/contests/:id/submissions`
- `GET /api/contests/:id/standings`
