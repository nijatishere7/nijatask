# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **People on their own:** anyone who signs in with Google. They keep personal tasks with deadlines and can start or join a group later.
- **Mentees:** learners in a mentor programme, bootcamp, study group or internship. They see tasks from their mentor, mark progress, submit work (a link, a short note or an attachment) and read the mentor's feedback. They also keep personal tasks.
- **Mentors:** anyone who creates a group; each runs one. They share a group code or invite link, approve join requests, assign tasks to the whole group, chosen mentees or one mentee, review submissions (approve or request changes, with saved feedback snippets), discuss work in per-task comments and watch each mentee's progress.
- **Operator:** the person running the deployment, with CLI scripts (mentee transfer, deactivate or delete a user, progress report, backup). No web UI for this role.

Everyone uses the app on phone and laptop about equally. Visitors can try it through demo mode, a one-click demo account on a data set that resets daily.

## Product Purpose

One place for your own tasks and for mentor-mentee work: tasks with deadlines, submission and review, and progress tracking. Success: mentees always know what is due and what the mentor said; mentors see who is behind without chasing anyone.

## Positioning

A small, opinionated tool for mentoring that is also useful alone, not a team suite: open to anyone with a Google account, no admin panel, groups joined only with the mentor's approval, and a mentor task is only "done" when the mentor approves the submission.

## Operating Context

- Flow: someone signs in with Google and starts alone; creating a group makes them its mentor and gives a group code `GRP-...` and an invite link; others join with it and wait; the mentor approves. One role and one group at a time. Mentees can leave, mentors can close the group, and everyone can delete their account.
- Sign-ups are open or closed by a server setting; existing accounts and the demo are not affected.
- Task types: group (all approved mentees, or a chosen subset), private (one mentee), personal (own). A group or private task can be created as a weekly series (2-12 copies, 7 days apart, one notification).
- Task list: grouped by time (needs review first for mentors, then overdue, today, this week, later, approved); a mentor can filter by mentee and duplicate a task. Approved tasks more than 14 days past their deadline move to a lazily loaded archive.
- Submission flow: to do, in progress, submit (note or link required), in review, then the mentor approves (locked) or requests changes (reason required), and the mentee submits again. Late submissions are flagged.
- Each mentee-task pair has a comment thread between mentor and mentee (last 25 comments).
- In-app notifications (bell, polled every minute): new task, deadline change, submission, review result, comment, join request, reject/remove; deadline reminders 24 h before.
- Installable to the home screen (web app manifest) with a service worker that caches the app shell for offline loading.

## Capabilities and Constraints

- Stack: React 19 + Vite + Tailwind CSS v4 client; Express 5 + MongoDB server.
- UI language: English only.
- Sign-in: Google only, no passwords.
- Limits: 500 tasks per user, 50 mentees and 50 requests per group, 50 MB of files per user, 200 changes in 15 minutes (`server/src/config/limits.ts`). Files from former groups are never deleted automatically: the user sees and deletes them on the Profile page.
- Open: email reminders (need a mail provider).
- Product decisions open: a read-only report page for the operator (conflicts with "no admin panel"), cohorts or seasons.

## Brand Commitments

- Name: **NijaTask**.
- Visual style: cool off-white background, indigo as the primary colour, amber for attention, soft rounded corners. A dark theme must also be supported.
- Voice: plain, friendly English in sentence case.

## Evidence on Hand

No testimonials or usage numbers are in the repo. Do not invent them.

## Product Principles

1. What is due next, and what the mentor said, is always one glance away.
2. The mentor's approval is the only "done" for mentor tasks; the UI never suggests otherwise.
3. Behind-schedule work is visible to the mentor early and plainly, without shaming the mentee.
4. Works the same on a phone as on a laptop at a desk.
