# Nijatask Operations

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
cd ../client; npm run lint; npm test
$env:VITE_API_URL='http://localhost:5000/api'; npm run build   # the build needs an API address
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
| `npm run cleanup-files [-- --yes]` | Deletes Cloudinary files that are not linked to anything (older than 24 hours) or too large, and corrects the space each user takes up; without `--yes` it only previews |
| `npm run backup [-- --out <dir>]` | Writes the whole DB to `~/Nijatask-backups/nijatask-backup-*.json.gz` (outside the project) |
| `npm run restore -- --file <path> [--yes]` | Restores a backup; without `--yes` it only previews |
| `npm run seed-demo [-- --confirm <db-name>]` | Replaces the demo accounts and their data with a fresh seed; real accounts are not touched (see Demo mode) |
| `npm run reset-all [-- --confirm <db-name>]` | **Deletes everything** (see note) |

> **`reset-all`:** wipes all collections and the Cloudinary `nijatask/` folder.
> - Without `--confirm` it only shows counts; to delete, type the database name.
> - Indexes are kept.

## Go-live checklist (opening the app to everyone)

In this order. Until step 9 only the demo is open to strangers.

1. **Render:** set `GOOGLE_CLIENT_ID` (see [Google sign-in](#google-sign-in)). Leave `SIGNUP_OPEN` empty.
2. **GitHub:** merge the pull request into `main`.
3. **Render and Vercel:** wait until both have deployed that commit. Sign-ups are still off. The merge starts both by itself, and Vercel is usually ready first: until Render is live too, signed-out visitors read "Could not reach the server. Check your internet connection." and can neither sign in nor open the demo. This passes by itself.
4. **Check the live site and the database:**
   - Both demo buttons work.
   - Run the `reset-demo` job by hand in cron-job.org. It answers `{"ok":true}` and the demo is fresh again.
   - Nobody unexpected has an account: in Atlas, the `users` collection with the filter `{ "isDemo": { "$ne": true } }` is empty.
5. **cron-job.org:** add the daily `cleanup-files` job (see [Daily and 10-minute jobs](#daily-and-10-minute-jobs-cron-required)) and run it once. It answers `"failed":0`.
6. **A real iPhone:** open the site in Safari, add it to the Home Screen, open it from the icon and press "Continue with Google". The right answer is "Sign-ups aren't open yet": Google works, and no account was made.
7. **Vercel:** set `VITE_CONTACT_EMAIL` to the public contact address and deploy again (it is built into the site). Check that `/privacy` and `/terms` show it.
8. **Google Cloud:** under Google Auth Platform > Audience, the app should be "In production", not "Testing". Google lets the basic sign-in this app uses (name and email) through in "Testing" too, but "In production" is the right setting for an app that is open to everyone.
9. **Render:** set `SIGNUP_OPEN=1`. Only `1` opens sign-ups, `true` does not.
10. **Try it once for real:** sign up with Google, add a task with a file, then delete the account on the Profile page. Afterwards the filter of step 4 no longer lists your account, and the file is gone from Cloudinary. Other accounts in the list are now real users: leave them alone.

**To close sign-ups again:** empty `SIGNUP_OPEN` in Render. People who already have an account and the demo are not affected.

**To roll back:** close sign-ups first. Often that is enough, because it stops new accounts while you fix the problem. To go back to an older version, choose the earlier deploy in Render ("Rollback") and in Vercel ("Instant Rollback"), always both.

> **Warning:** in the version before this release, the `reset-demo` job deletes **every** account, not only the demo. Before you roll the server back that far, switch off the `reset-demo` job in cron-job.org and make a backup. That version also has no Google sign-in, so real users cannot sign in until you go forward again.

**To go forward again,** in this order:

1. Deploy the new version in Render and Vercel. After an Instant Rollback, Vercel does not put a new deployment on the production domain by itself: promote it (project overview > "Manage" on the production deployment > choose it > "Confirm"). Then check that it is live: the welcome page shows the Google button again.
2. Only then switch the `reset-demo` job back on. The other way round, the old version could still run it and delete every account.
3. Check that automatic deploys are on again in Render: a rollback can switch them off. In Vercel, promoting the deployment in step 1 has switched them on again.
4. Open sign-ups again when you are ready.

## Production

### Server (Render)

- Root `server`.
- Build: `npm ci --include=dev && npm run build`.
- Start: `npm start`.
- Env: `NODE_ENV=production`, `MONGO_URI`, `JWT_SECRET` (48+ random bytes), `CLIENT_ORIGIN` (e.g. `https://nijatask.vercel.app`), `TRUST_PROXY=3` (see below), `GOOGLE_CLIENT_ID` and `SIGNUP_OPEN` (see the next section). All variables are documented in `server/.env.example`.

#### Google sign-in

- `GOOGLE_CLIENT_ID`: OAuth client ID (Web application) from Google Cloud, with the frontend origins as authorised JavaScript origins (exact origins, e.g. `https://nijatask.vercel.app`). If empty, `POST /api/auth/google` returns 404 and the welcome page shows no Google button. The ID is not a secret, but it belongs in the environment, not in the repository.
- `SIGNUP_OPEN=1` lets new people create an account. With anything else only existing accounts sign in (403 `SIGNUP_CLOSED`), and new people read "Sign-ups aren't open yet". Even when open, sign-ups pause (503) while the database is nearly full (see [MongoDB Atlas](#mongodb-atlas)).
- Accounts are identified by Google's account ID, not the email, so two accounts can show the same email. The CLI scripts refuse an email that matches more than one account and list their IDs.

#### Rate limits and TRUST_PROXY

The general API limit is 600 requests per 15 minutes. A signed-in request (a token with a valid signature that has not expired) is counted per user and address, so people behind one school or office address do not share it; everything else is counted per address. On top of that, one address gets 6000 requests per 15 minutes in all, however many accounts it uses. These are stricter (also per 15 minutes; the answer is 429):

| What | Limit | Counted per |
|---|---|---|
| Requests that change something (all but GET, HEAD and OPTIONS), except sign-in, `/api/internal` and error reports | 200, for demo accounts 60 | user and address |
| Google sign-in | 20 failed, 60 in all | address |
| Joining a group | 20 failed | user and address |
| Opening an invite link | 20 failed | user and address |
| Demo logins | 30 | address |
| Browser error reports | 30 | address |

- A Google sign-in counts as failed only when the request or the Google token is wrong, and not before that is known, so a class of 50 can sign in at the same moment. Refusals because sign-ups are closed or paused do not count as failed. More than 60 people behind one address have to spread out over a quarter of an hour.
- Guessing a group code is hopeless. There are 32^8 codes (about 1.1 trillion). One account at one address can try 40 in 15 minutes, 20 by joining and 20 by opening links. With 1,000 groups it would need about 780 years on average to hit any of them. One address with hundreds of accounts, at its 6000 requests per 15 minutes, would still need about 5 years. A hit only shows the mentor's name and lets the finder ask to join.

`TRUST_PROXY` is the number of proxies between the visitor and the server. For Render it is `3`, checked on the live site in December 2026: the limits see the real visitor address, and forged address headers change nothing. Render can change this, so check it again if visitors get blocked together.

- **Too low:** the server sees a proxy's address, so visitors share one limit and one person can block sign-in for others.
- **Too high:** a visitor can fake their address with an `X-Forwarded-For` header and avoid the limits.

To check it, open `/api/health` and look at the `pk` value in the `RateLimit-Policy` response header. It must stay the same for repeated requests from one network, differ on another network (Wi-Fi and mobile data), and not change when the request sends its own `X-Forwarded-For` header. For the last check, compare the two values:

```powershell
curl.exe -s -D - -o NUL https://<server>/api/health | findstr /i ratelimit-policy
curl.exe -s -D - -o NUL -H "X-Forwarded-For: 203.0.113.9" https://<server>/api/health | findstr /i ratelimit-policy
```

Generate `JWT_SECRET`:

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

### Client (Vercel)

- Root `client`, `VITE_API_URL=https://<server>/api`.
- `VITE_CONTACT_EMAIL`: the public contact address on the privacy and terms pages. If empty, they show only the GitHub repository. Both variables are built into the site, so deploy again after a change.
- `vercel.json` handles the SPA rewrite and `sw.js` caching.

### Files: Cloudinary (optional)

- `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`.
- If empty, file upload is hidden.
- Limits (`server/src/config/limits.ts`): 10 MB for an image or document, 20 MB for a video, 50 MB of files and 20 uploads per hour for each user, no ZIP files.
- Attaching a file makes the server look it up through the Cloudinary Admin API, whose hourly allowance all users share. Each Google account gets 40 look-ups per hour, then 429; deleting the Nijatask account does not reset them. If Cloudinary does not answer, the user gets a 503 and the log has a `[storage]` line.
- When a mentee is no longer in a group, the files they handed in there stay and keep counting towards their 50 MB. Nothing is deleted automatically: the "Files" card on the Profile page shows how much space they take up and has a button to delete them. This also removes them for the former mentor.
- Uploads pause for everybody (503) while 80% of the Cloudinary allowance is used. The server asks Cloudinary once an hour; if that fails, uploads stay open and the log has a `[capacity]` line.
- Cloudinary cannot limit the size of a direct upload. It reports each upload to `POST https://<server>/api/internal/cloudinary` (signed with the API secret), and the server deletes a file that is too large. The address comes from `RENDER_EXTERNAL_URL`, which Render sets by itself; nothing has to be configured in Cloudinary. On a local machine there are no reports, and the daily cleanup does the job.

### Push: Web Push (optional)

- Generate keys with `npx web-push generate-vapid-keys`, then set `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY`.
- If empty, only in-app notifications work.

> **Note:** don't change the VAPID keys later, or every device must subscribe again.

### Daily and 10-minute jobs: cron (required)

1. Set `CRON_SECRET` (32+ chars).
2. On [cron-job.org](https://cron-job.org), add a job every 10 minutes:
   - `POST https://<server>/api/internal/reminders`
   - Header: `Authorization: Bearer <CRON_SECRET>`
   - It wakes the server and sends reminders.
3. Add a second job **once a day**. It is required, not optional:
   - `POST https://<server>/api/internal/cleanup-files` (same header)
   - It deletes Cloudinary files that are older than 24 hours and not linked to anything, or too large.
   - It gives users back the space of cancelled uploads. Without it, a cancelled upload counts towards their 50 MB for ever.
   - It removes what requests still running left behind after an account or a task was deleted. This part also works without file upload.
   - The answer is `{"ok":true,"deleted":0,"failed":0}`. If `failed` is above 0 on several days, look for `[cleanup]` in the Render logs.
4. On a demo deployment, add a third job **once a day** (see Demo mode below):
   - `POST https://<server>/api/internal/reset-demo` (same header)

> **Notes:**
> - Free Render sleeps when idle, and the built-in timer stops with it.
> - The Cloudinary Admin API has an hourly limit, so don't call cleanup more often.

### Demo mode

- Set `DEMO_MODE=1` on the server. Leave it empty to turn the demo off.
- The welcome page then offers **Try as mentor** and **Try as mentee** (`GET /api/auth/options` reports whether the demo is on; `POST /api/auth/demo` signs in as the shared demo account). With `DEMO_MODE` off, `POST /api/auth/demo` and `reset-demo` return 404 like an unknown route.
- Demo accounts cannot subscribe to push, create, close, join or leave a group, change the group code, remove a mentee, change or delete the account, or upload files (403 `DEMO_READ_ONLY`).
- Seed the first time with `npm run seed-demo`; after that the `reset-demo` cron job (daily, bearer `CRON_SECRET`) does the same. The reset still works when Cloudinary is not configured.
- Demo mode can share a database with real accounts. The reset deletes only the demo accounts, the tasks they own, the related progress, notifications and push subscriptions, and files no longer used by anything else. A real account linked to the demo mentor is kept and unlinked.
- The daily `cleanup-files` job (step 3 above) removes any file a reset could not delete.
- If a reset fails half-way, the demo can stay off until the next one: the demo buttons answer "The demo is being reset. Try again in a minute." for longer than a minute. Run the `reset-demo` job by hand in cron-job.org; it can always run again.

### Monitoring

- Render: set Health Check Path to `/api/health`; it returns 503 if the DB is down.
- Optional: a free UptimeRobot check on the same URL.
- Errors appear in the Render logs tagged `[server error]` and `[client error]`.

### MongoDB Atlas

- Network Access: allow Render's outbound IPs (service → Connect → Outbound).
- Add your own IP temporarily while running scripts.
- Use a strong DB user password.
- Atlas M0 holds 512 MB. From 80% on, new accounts, tasks, comments and submissions are refused (503, "Nijatask is full right now. Please try again later."). Reading, reviewing, editing, leaving, deleting and the demo reset still work. The server checks the size every 10 minutes at most; if that fails, nothing is refused and the log has a `[capacity]` line.
- What one person can fill is limited (`server/src/config/limits.ts`, `server/src/models/TaskProgress.ts`): 500 tasks per user, 50 mentees and 50 requests per group, the last 8 history steps and 25 comments for each mentee on a task (under 150 KB in all), and about 200 notifications per user (the oldest go first, and all go after 60 days).

### Backups

- Atlas M0 has no automatic backups. Once a week, on your own computer (your IP must be allowed in Atlas and `server/.env` must hold the production `MONGO_URI`):

  ```powershell
  cd server; npm run backup
  ```

- The file goes to `Nijatask-backups` in your home folder, outside the project. Check that the printed counts look right, and keep the last few files.
- **Never commit a backup.** The repository is public. With `--out`, choose a folder outside it (git ignores only `backups/`).
- Uploaded files are not in the backup, only the references to them.
- To restore, run `npm run restore -- --file <path>`, and not at the time the daily `cleanup-files` job runs. A restore **replaces** the current data: everything newer than the backup is lost, new accounts too. Run `npm run backup` first. It also brings back accounts that were deleted after the backup was made.

> **Note:** backup files are not encrypted and hold all user data (names, emails, tasks).
> - Don't keep them in synced folders (OneDrive, Dropbox).
> - Put them in an encrypted archive (e.g. 7-Zip AES-256) before moving them anywhere.
