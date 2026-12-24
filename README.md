# Nijatask

Task tracking platform for mentors, mentees and personal use.

**Live demo:** [nijatask.vercel.app](https://nijatask.vercel.app). Press **Try as mentor** or **Try as mentee**, no sign-up needed. The first load can take up to a minute, because the free server sleeps when nobody uses it.

## Project Overview

**Nijatask** is a full-stack platform for managing tasks, submissions, reviews and progress between mentors and mentees. It also works as a personal task list.

Users can create group, private and personal tasks, hand in work with files, get in-app and push notifications, and run their own groups through invite links, without an admin panel.

This project was designed and developed end-to-end, including the frontend architecture, REST API, database models, authentication flow, PWA support and automated tests.

## Tech Stack

### Frontend
- React 19
- TypeScript
- Vite
- Tailwind CSS v4
- React Router 7
- PWA (Service Worker & Web Push)

### Backend
- Node.js
- Express 5
- TypeScript
- MongoDB
- Mongoose
- Google Sign-In & JWT
- Zod Validation
- Cloudinary (File Storage)
- Web Push (VAPID)

### Testing & Hosting
- Vitest and `node:test` with an in-memory MongoDB
- GitHub Actions on every pull request
- Vercel, Render and MongoDB Atlas

## How It Works

No admin panel: your role comes from what you do.
1. Sign in with Google and use the app alone for personal tasks.
2. Create a group to become its mentor and get an invite link and a group code (`GRP-XXXX-XXXX`).
3. Mentees join with the link or code and see the group's tasks once the mentor approves them.
4. Mentees submit their work; the mentor approves it or requests changes.

## Platform Features

### Mentor & Mentee Workflow
- Group tasks (all or selected mentees), private one-to-one tasks and personal tasks
- Weekly series (2–12 weeks) and archiving 14 days after the deadline
- Submissions with a note, link or files
- Approval or change requests with feedback, and saved feedback snippets
- Late-submission tracking, action history and comment threads
- Approved work can be shared with the group as an example

### Files & Notifications
- Direct browser-to-Cloudinary uploads (up to 5 files; 10 MB for images and documents, 20 MB for videos)
- Signed file links that expire within 2 hours, and automatic cleanup of unused files
- In-app and push notifications, with a reminder 24 hours before a deadline
- Installable PWA that opens offline (push on iPhone needs the installed app, iOS 16.4+)

### Accounts & Security
- Google sign-in, so no passwords are stored
- Sign out on all devices, and self-service account deletion
- Rate limiting, Zod validation, security headers and per-user limits
- Shared demo accounts that reset every 24 hours, separate from real accounts

## Main Pages

### Public Pages
- `/login`: Sign in with Google or try the demo
- `/join/<code>`: Group invite link
- `/guide`: User guide
- `/privacy`: Privacy notice
- `/terms`: Terms of use

### Mentee & Mentor Pages
- `/`: Tasks grouped by deadline (`/?task=<id>` direct link)
- `/group`: Create or join a group, invite link, join requests and mentee progress
- `/profile`: Name, installation, push notifications, file space and account deletion

## Quick Start

Requires **Node.js 20+**. The backend runs on a temporary in-memory database, so no other accounts are needed.

```powershell
# Backend
cd server
npm install
copy .env.example .env
```

In `server/.env`, set `DEMO_MODE=1` and a `JWT_SECRET` of at least 32 characters. This command makes one:

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Then start the backend, and the frontend in a second terminal:

```powershell
# Backend (in server)
npm run dev:memory

# Frontend (in client)
npm install
npm run dev
```

Open `http://localhost:5173` and try the demo. Tests run with `npm test` in either folder. For a real database, deployment and CLI scripts, see [docs/OPERATIONS.md](docs/OPERATIONS.md).

## License

[MIT](LICENSE)
