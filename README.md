# NijaTask

A task tracker for one person or a group: keep your own tasks, or create a group where mentors assign work, mentees submit it, mentors review it, and everyone sees progress at a glance.

## Live demo

**https://nijatask.vercel.app**

Use the **Try as mentor** and **Try as mentee** buttons on the welcome page; no sign-up needed. Open the app in two browsers (one per role) to see both sides of a review. Demo data is shared between visitors and reset daily, and demo accounts cannot upload files, turn on push notifications, or change groups and account settings.

The API runs on a free Render instance, so the first request after a quiet period can take up to a minute.

## How it works

While sign-ups are open, anyone can sign in with Google, without an invitation. The demo needs no account. There is no admin panel; everyone starts on their own and picks a role by what they do:

1. A new account can be used alone, for personal tasks.
2. Creating a group makes you its mentor and gives you a group code (`GRP-XXXX-XXXX`).
3. Mentees join with the invite link or group code and wait until the mentor approves them.
4. The mentor creates tasks; mentees work on them, submit a note, link or files, and the mentor approves or requests changes with feedback.

## Features

**Tasks**
- Personal tasks for anyone, without a group
- Group tasks (all mentees or a chosen subset) and private one-to-one tasks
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

**Accounts and groups**
- Google sign-in (no passwords are stored); sign-ups can be opened and closed with one setting
- Create, join, leave or close a group yourself; invite links survive the sign-in
- Change your name, sign out on all devices, or delete the account with everything in it
- Guide, privacy notice and terms inside the app

**Security and limits**
- JWT sessions that can be ended everywhere at once, rate limiting per user and address, Zod validation
- Caps that keep a free-tier deployment alive: 500 tasks per user, 50 mentees per group, and a pause on sign-ups or uploads when storage is nearly full
- The daily demo reset touches only demo data, so the demo and real accounts can share a database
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

### Environment variables

The server needs only `MONGO_URI` and `JWT_SECRET`; each of the others turns a feature on. All of them are explained in [`server/.env.example`](server/.env.example) and [`client/.env.example`](client/.env.example).

| Variable | Purpose |
|---|---|
| `MONGO_URI`, `JWT_SECRET` | Database and session signing (required) |
| `CLIENT_ORIGIN`, `TRUST_PROXY` | Allowed frontend origins; number of proxies in front of the server (required in production) |
| `GOOGLE_CLIENT_ID` | Turns on Google sign-in |
| `SIGNUP_OPEN` | `1` lets new people create an account; existing accounts can always sign in |
| `DEMO_MODE` | `1` turns on the demo accounts |
| `CLOUDINARY_*` | File uploads |
| `VAPID_*` | Push notifications |
| `CRON_SECRET` | Lets an external scheduler run the reminders, the cleanup and the demo reset |
| `VITE_API_URL` (client) | Address of the API (required for a production build) |
| `VITE_CONTACT_EMAIL` (client) | Contact address on the privacy and terms pages |

To try Google sign-in locally, set `GOOGLE_CLIENT_ID` to an OAuth client that allows `http://localhost:5173`, and `SIGNUP_OPEN=1`.

For a real database, file uploads, push notifications and deployment, see [docs/OPERATIONS.md](docs/OPERATIONS.md).

## Testing

```powershell
# from the repo root
# server: type check, API tests (in-memory MongoDB), build
cd server; npm run typecheck; npm test; npm run build

# client: lint, unit tests, build
cd ../client; npm run lint; npm test
$env:VITE_API_URL='http://localhost:5000/api'; npm run build   # the build needs an API address
cd ..
```

The server tests cover the API end to end, including account deletion, the limits, the demo reset and Google sign-in; Google and Cloudinary are replaced with fakes, so no test contacts them. The same checks run in GitHub Actions on every pull request.

## Project structure

```
client/                React app (Vite)
  public/              manifest, service worker, icons
  src/pages/           route-level pages
  src/features/        tasks, groups, mentor tools, sign-in, account, install, notifications, attachments
  src/components/      shared UI
  src/services/        API client
server/                Express API
  src/config/          environment, limits, database
  src/routes/          auth, group, mentor, tasks, notifications, push, uploads, internal
  src/models/          Mongoose models
  src/services/        accounts, groups, Google, storage, limits, cleanup, reminders, demo
  src/scripts/         operator CLI (backup, reports, ...)
  src/tests/           API tests
docs/OPERATIONS.md     CLI scripts, deployment and operations
PRODUCT.md, DESIGN.md  product context and design system
```

## Pages

| Route | Page |
|---|---|
| `/` | Tasks, grouped by time (`/?task=<id>` deep link, `?type=` filter) |
| `/login` | Welcome page: sign in with Google, or try the demo |
| `/group` | Create a group or join one with a code; mentor: invite link, join requests, mentee progress; mentee: their mentor, leaving the group |
| `/join/<code>` | Invite link: whose group it is, and sending a join request |
| `/profile` | Name, install, push notifications, sessions, deleting the account |
| `/guide` | User guide |
| `/privacy` | Privacy notice |
| `/terms` | Terms of use |

## License

[MIT](LICENSE)

## Author

Built by [nijatishere7](https://github.com/nijatishere7).
