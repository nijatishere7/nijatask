# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Mentees:** learners in a mentor programme, bootcamp, study group or internship. They see tasks from their mentor, mark progress, submit work (a link, a short note or an attachment) and read the mentor's feedback. They also keep personal tasks.
- **Mentors:** people who run one group. They share a group code, approve join requests, assign tasks to the whole group, chosen mentees or one mentee, review submissions (approve or request changes, with saved feedback snippets), discuss work in per-task comments and watch each mentee's progress.
- **Coordinator:** whoever runs the CLI scripts (mentor invite codes and revoke, password reset, mentee transfer, deactivate or delete a user, programme report). No web UI for this role.

Both roles use the app on phone and laptop about equally. Visitors can try it through demo mode, a one-click demo account on a data set that resets daily.

## Product Purpose

One place for mentor-mentee work: tasks with deadlines, submission and review, and progress tracking. Success: mentees always know what is due and what the mentor said; mentors see who is behind without chasing anyone.

## Positioning

A small, opinionated tool for mentor programmes, not a generic task manager: no admin panel, onboarding only through one-time mentor invite codes and mentor-approved group codes, and a mentor task is only "done" when the mentor approves the submission.

## Operating Context

- Flow: coordinator issues an `MNT-...` invite code, the mentor registers and gets a group code `GRP-...`, a mentee registers with it and waits, the mentor approves.
- Task types: group (all approved mentees, or a chosen subset), private (one mentee), personal (own). A group or private task can be created as a weekly series (2-12 copies, 7 days apart, one notification).
- Task list: grouped by time (needs review first for mentors, then overdue, today, this week, later, approved); a mentor can filter by mentee and duplicate a task. Approved tasks more than 14 days past their deadline move to a lazily loaded archive.
- Submission flow: to do, in progress, submit (note or link required), in review, then the mentor approves (locked) or requests changes (reason required), and the mentee submits again. Late submissions are flagged.
- Each mentee-task pair has a comment thread between mentor and mentee (last 100 comments).
- In-app notifications (bell, polled every minute): new task, deadline change, submission, review result, comment, join request, reject/remove; deadline reminders 24 h before.
- Installable to the home screen (web app manifest) with a service worker that caches the app shell for offline loading.

## Capabilities and Constraints

- Stack: React 19 + Vite + Tailwind CSS v4 client; Express 5 + MongoDB server.
- UI language: English only.
- Open: email reminders and password self-reset (need a mail provider).
- Product decisions open: a read-only coordinator report page (conflicts with "no admin panel"), cohorts or seasons.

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
