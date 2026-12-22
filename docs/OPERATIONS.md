# NijaTask Operations

Checks, CLI scripts and production setup. For the project overview, see the [README](../README.md).

## Local setup

Requires Node.js 20+.

Server (from the repo root):

```powershell
cd server; npm install; copy .env.example .env   # then fill in .env
npm run dev          # uses the database in .env
npm run dev:memory   # temporary in-memory DB (prints test session tokens); with DEMO_MODE=1 it also seeds demo data
```

Client (in a second terminal started at the repo root):

```powershell
cd client; npm install; npm run dev
```

## Checks

```powershell
# from the repo root
cd server; npm run typecheck; npm test; npm run build    # API tests run on an in-memory DB
cd ../client; npm run lint; npm test; npm run build
cd ..
```

## CLI scripts (`server/`)

All scripts connect to the database in `.env`. `update-user`, `deactivate-user` and `delete-user` also take `--id <userId>` instead of `--email` (two Google accounts can share an email).

| Command | What it does |
|---|---|
| `npm run update-user -- --email name@example.com --name "Jane Doe" [--yes]` | Fixes a name; without `--yes` it only previews. The email comes from Google |
| `npm run transfer-mentees -- --from mentor1@example.com --to mentor2@example.com` | Moves mentees to another mentor (`--mentee` for one) |
| `npm run deactivate-user -- --email name@example.com [--undo]` | Blocks an account without deleting it |
| `npm run delete-user -- --email name@example.com [--yes]` | Deletes a user, their tasks and their files; a mentor's group is closed first. Without `--yes` it only previews |
| `npm run report [-- --out report.csv]` | Progress by group, optional CSV |
| `npm run cleanup-files [-- --yes]` | Deletes old Cloudinary files not linked to anything |
| `npm run backup [-- --out <dir>]` | Writes the whole DB to `~/NijaTask-backups/nijatask-backup-*.json.gz` (outside the project) |
| `npm run restore -- --file <path> [--yes]` | Restores a backup; without `--yes` it only previews |
| `npm run seed-demo [-- --confirm <db-name>]` | Replaces the demo accounts and their data with a fresh seed; real accounts are not touched (see Demo mode) |
| `npm run reset-all [-- --confirm <db-name>]` | **Deletes everything** (see note) |

> **`reset-all`:** wipes all collections and the Cloudinary `nijatask/` folder.
> - Without `--confirm` it only shows counts; to delete, type the database name.
> - Indexes are kept.

## Production

### Server (Render)

- Root `server`.
- Build: `npm ci --include=dev && npm run build`.
- Start: `npm start`.
- Env: `NODE_ENV=production`, `MONGO_URI`, `JWT_SECRET` (48+ random bytes), `CLIENT_ORIGIN` (e.g. `https://nijatask.vercel.app`), `TRUST_PROXY` (see below). All variables are documented in `server/.env.example`.

#### Google sign-in

- `GOOGLE_CLIENT_ID`: OAuth client ID (Web application) from Google Cloud, with the frontend origins as authorised JavaScript origins. If empty, `POST /api/auth/google` returns 404.
- `SIGNUP_OPEN=1` lets new people create an account. Otherwise only existing accounts sign in (403 `SIGNUP_CLOSED`).
- Accounts are identified by Google's account ID, not the email, so two accounts can show the same email. The CLI scripts refuse an email that matches more than one account and list their IDs.

#### Rate limits and TRUST_PROXY

The general API limit is 600 requests per 15 minutes. A signed-in request (a token with a valid signature that has not expired) is counted per user and address, so people behind one school or office address do not share it; everything else is counted per address. The stricter limits on sign-in, demo logins, group codes and browser error reports are always per address.

`TRUST_PROXY` is the number of proxies between the visitor and the server, and Render has more than one.

- **Too low:** the server sees a proxy's address, so visitors share one limit and one person can block sign-in for others.
- **Too high:** a visitor can fake their address with an `X-Forwarded-For` header and avoid the limits.

To check it, open `/api/health` and look at the `pk` value in the `RateLimit-Policy` response header. It must stay the same for repeated requests from one network, differ on another network (Wi-Fi and mobile data), and not change when the request sends its own `X-Forwarded-For` header.

Generate `JWT_SECRET`:

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

### Client (Vercel)

- Root `client`, `VITE_API_URL=https://<server>/api`.
- `vercel.json` handles the SPA rewrite and `sw.js` caching.

### Files: Cloudinary (optional)

- `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`.
- If empty, file upload is hidden.

### Push: Web Push (optional)

- Generate keys with `npx web-push generate-vapid-keys`, then set `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY`.
- If empty, only in-app notifications work.

> **Note:** don't change the VAPID keys later, or every device must subscribe again.

### Reminders: cron (required on free Render)

1. Set `CRON_SECRET` (32+ chars).
2. On [cron-job.org](https://cron-job.org), add a job every 10 minutes:
   - `POST https://<server>/api/internal/reminders`
   - Header: `Authorization: Bearer <CRON_SECRET>`
   - It wakes the server and sends reminders.
3. If file upload is on, add a second job **once a day**:
   - `POST https://<server>/api/internal/cleanup-files` (same header)
   - It deletes unlinked Cloudinary files older than 24 hours.
4. On a demo deployment, add a third job **once a day** (see Demo mode below):
   - `POST https://<server>/api/internal/reset-demo` (same header)

> **Notes:**
> - Free Render sleeps when idle, and the built-in timer stops with it.
> - The Cloudinary Admin API has an hourly limit, so don't call cleanup more often.

### Demo mode

- Set `DEMO_MODE=1` on the server. Leave it empty to turn the demo off.
- The login page then offers **Try as mentor** and **Try as mentee** (`GET /api/auth/options` reports whether the demo is on; `POST /api/auth/demo` signs in as the shared demo account). With `DEMO_MODE` off, `POST /api/auth/demo` and `reset-demo` return 404 like an unknown route.
- Demo accounts are read-only for push subscription, group code and membership changes, and cannot upload files (403 `DEMO_READ_ONLY`).
- Seed the first time with `npm run seed-demo`; after that the `reset-demo` cron job (daily, bearer `CRON_SECRET`) does the same. The reset still works when Cloudinary is not configured.
- Demo mode can share a database with real accounts. The reset deletes only the demo accounts, the tasks they own, the related progress, notifications and push subscriptions, and files no longer used by anything else. A real account linked to the demo mentor is kept and unlinked.
- With file upload on, keep the daily `cleanup-files` job (step 3 above): it removes any file a reset could not delete.

### Monitoring

- Render: set Health Check Path to `/api/health`; it returns 503 if the DB is down.
- Optional: a free UptimeRobot check on the same URL.
- Errors appear in the Render logs tagged `[server error]` and `[client error]`.

### MongoDB Atlas

- Network Access: allow Render's outbound IPs (service → Connect → Outbound).
- Add your own IP temporarily while running scripts.
- Use a strong DB user password.

### Backups

- Atlas M0 has no automatic backups: run `npm run backup` weekly.

> **Note:** backup files are not encrypted and hold all user data (names, emails, tasks).
> - Don't keep them in synced folders (OneDrive, Dropbox).
> - Put them in an encrypted archive (e.g. 7-Zip AES-256) before moving them anywhere.
