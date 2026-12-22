# NijaTask

A mentor–mentee task and progress tracker: mentors assign work, mentees submit it, mentors review it, and everyone sees progress at a glance.

## Live demo

**https://nijatask.vercel.app**

Use the **Try as mentor** and **Try as mentee** buttons on the login page; no sign-up needed. Open the app in two browsers (one per role) to see both sides of a review. Demo data is shared between visitors and reset daily, and demo accounts cannot upload files, change push settings or group codes, or remove group members.

The API runs on a free Render instance, so the first request after a quiet period can take up to a minute.

## How it works

There is no admin panel. People sign in with Google (or try the demo), and groups are joined with codes:

1. A new account can be used alone, for personal tasks.
2. Creating a group makes you its mentor and gives you a group code (`GRP-XXXX-XXXX`).
3. Mentees join with the group code or invite link and wait until the mentor approves them.
4. The mentor creates tasks; mentees work on them, submit a note, link or files, and the mentor approves or requests changes with feedback.

## Features

**Tasks**
- Group tasks (all mentees or a chosen subset), private one-to-one tasks and personal tasks
- Weekly series (2–12 weeks) and automatic archiving of old approved tasks
- Task list grouped by time, with a progress strip and per-mentee filters

**Submission and review**
- Submit a note, link or files; withdraw before review
- Approve, or request changes with feedback; late submissions are flagged
- Comment thread per mentee and task, action history, saved feedback snippets
- Shared examples from other mentees, when a mentor allows sharing

**Files and notifications**
- Direct browser-to-Cloudinary uploads (up to 5 files; 10 MB for images and documents, 20 MB for video, 50 MB per user), short-lived signed links, cleanup of orphaned files
- In-app notifications and Web Push (including iPhone, iOS 16.4+, on the installed app), plus 24-hour deadline reminders
- Installable PWA with an offline app shell

**Accounts and security**
- Google sign-in (no passwords are stored), JWT sessions, rate limiting, Zod validation
- Light and dark theme, English UI

## Tech stack

| Layer | Technology |
|---|---|
| Client | React 19, TypeScript, Vite, Tailwind CSS v4, React Router 7, hand-written service worker and web app manifest |
| Server | Node.js 20+, Express 5, TypeScript |
| Data | MongoDB, Mongoose 9 |
| Auth and validation | Google sign-in, JWT, Zod 4, Helmet, express-rate-limit |
| Files and push | Cloudinary, Web Push (VAPID) |
| Tests | node:test with mongodb-memory-server (server), Vitest (client) |
| Hosting | Vercel (client), Render (server), MongoDB Atlas, cron-job.org |

## Quick start

Requires Node.js 20+. No database or accounts needed: the dev server can run on a temporary in-memory MongoDB.

Server (PowerShell, from the repo root). First generate a secret, then paste it into the run command:

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

```powershell
cd server
npm install
$env:DEMO_MODE='1'; $env:JWT_SECRET='<paste the generated secret>'; $env:MONGO_URI='mongodb://unused'; npm run dev:memory
```

`npm run dev:memory` only needs `JWT_SECRET` (32+ characters) and `MONGO_URI` to be set, because the config requires them; the connection string is ignored in favour of the in-memory database. `DEMO_MODE=1` seeds demo data and enables the one-click demo buttons. You can put these variables in `server/.env` instead (copy `server/.env.example`). On bash use `DEMO_MODE=1 JWT_SECRET=... MONGO_URI=mongodb://unused npm run dev:memory`.

The server prints session tokens for a solo user, a mentor and a mentee (put one in the browser's `localStorage` under `nijatask_token` and reload), and listens on `http://localhost:5000`. All data is lost when it stops.

Client, in a second terminal started at the repo root:

```powershell
cd client
npm install
npm run dev
```

Open `http://localhost:5173`. The client talks to `http://localhost:5000/api` by default (see `client/.env.example`).

For a real database, file uploads, push notifications and deployment, see [docs/OPERATIONS.md](docs/OPERATIONS.md).

## Testing

```powershell
# from the repo root
# server: type check, API tests (in-memory MongoDB), build
cd server; npm run typecheck; npm test; npm run build

# client: lint, unit tests, build
cd ../client; npm run lint; npm test; npm run build
cd ..
```

## Project structure

```
client/                React app (Vite)
  public/              manifest, service worker, icons
  src/pages/           route-level pages
  src/features/        tasks, mentor tools, notifications, attachments
  src/components/      shared UI
  src/services/        API client
server/                Express API
  src/routes/          auth, tasks, mentor, notifications, push, uploads, internal
  src/models/          Mongoose models
  src/services/        reminders, demo seeding, reset, storage
  src/scripts/         operator CLI (backup, reports, ...)
  src/tests/           API and demo-mode tests
docs/OPERATIONS.md     CLI scripts, deployment and operations
PRODUCT.md, DESIGN.md  product context and design system
```

## Pages

| Route | Page |
|---|---|
| `/` | Tasks, grouped by time (`/?task=<id>` deep link, `?type=` filter) |
| `/login` | Sign in with Google, or try the demo |
| `/group` | Create a group or join one with a code; mentor: invite link, join requests, mentee progress; mentee: their mentor, leaving the group |
| `/join/<code>` | Invite link: whose group it is, and sending a join request |
| `/profile` | Account details, push preferences |
| `/guide` | User guide (install, notifications, file limits) |
| `/privacy` | Privacy notice |

## License

[MIT](LICENSE)

## Author

Built by [nijatishere7](https://github.com/nijatishere7).
