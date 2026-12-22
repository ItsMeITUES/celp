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

Open the Vite URL printed in the second terminal. The API creates contest and account tables and seeds six sample questions. Vite forwards `/api` to port `3001`.

Set private values for `CONTEST_JOIN_CODE` and `CONTEST_HOST_CODE`. For a hosted PostgreSQL service, set `DATABASE_URL` to its connection string and `WEB_ORIGIN` to the frontend origin.

## Contest behavior

- **On join:** each participant gets the full duration from their server-recorded join time.
- **Fixed start time:** everyone shares the organizer's scheduled start and server-enforced deadline. People can join before the scheduled time and wait in the arena.
- The organizer creates a contest from the UI with the host code. The new contest starts with six copies of the sample questions.
- The server keeps answer keys private, scores submissions, allows one final submission per participant, and saves results in PostgreSQL.

## Accounts

Participants register with an email, display name, and password, then sign in to join contests. Passwords use Node's scrypt password hashing. The browser stores a random session token; PostgreSQL stores only its hash. Sessions expire after 30 days. Password reset and email verification are not included.

## Prepare a single-container deployment

The Docker image builds the Vite app and serves static files and the API from the same origin. PostgreSQL remains a separate service. To validate the container locally, start Docker Desktop and run:

```powershell
docker compose --profile production up --build
```

Then open `http://localhost:3001`. For a hosting provider, configure `DATABASE_URL` with its PostgreSQL URL, set private `CONTEST_JOIN_CODE` and `CONTEST_HOST_CODE` values, and set `WEB_ORIGIN` to the public app origin. Expose port `3001` and keep the database on persistent managed storage. Do not use the sample local database password for a public deployment.

## API

- `GET /api/health`
- `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`, `POST /api/auth/logout`
- `GET /api/contests`
- `POST /api/contests`
- `GET /api/contests/:id`
- `POST /api/contests/:id/join`
- `GET /api/contests/:id/session`
- `POST /api/contests/:id/submissions`
- `GET /api/contests/:id/submissions`
- `GET /api/contests/:id/standings`

## Deploy on Render (free demo)

The root `render.yaml` is a Render Blueprint for the Docker web service and PostgreSQL database. Push this repository to GitHub, then in Render choose **New → Blueprint**, select the repository, enter private values for `CONTEST_JOIN_CODE` and `CONTEST_HOST_CODE`, and deploy. Render sets `DATABASE_URL` from the database resource and checks `/api/health`.

The Free plans are for a short demo: the web service can sleep when idle, and the free PostgreSQL database expires after 30 days. Upgrade the web service and database before relying on this for ongoing use.
