/**
 * Exercises the whole API flow against a temporary in-memory MongoDB (never touches a real database).
 * Run with: npm test
 */
import './setup';
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { connectDB, disconnectDB } from '../config/db';
import { createApp } from '../app';
import MentorInvite from '../models/MentorInvite';
import User from '../models/User';
import Task from '../models/Task';
import TaskProgress from '../models/TaskProgress';
import { runMigrations } from '../config/migrations';
import { runDeadlineReminders } from '../services/reminders';
import { generateCode, hashCode } from '../utils/codes';
import { storage } from '../services/storage';
import { pusher, type PushMessage } from '../services/push';
import PushSubscription from '../models/PushSubscription';
import Notification from '../models/Notification';
import { exportDatabase, importDatabase, readBackup } from '../services/backup';
import { updateUser } from '../services/updateUser';

let mongo: MongoMemoryServer;
let server: Server;
let base = '';

type Res = { status: number; body: any; headers: Headers }; // eslint-disable-line @typescript-eslint/no-explicit-any

const api = async (method: string, path: string, body?: unknown, token?: string): Promise<Res> => {
  const res = await fetch(`${base}/api${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null, headers: res.headers };
};

const inHours = (h: number) => new Date(Date.now() + h * 3600_000).toISOString();

// State shared between tests
const s: Record<string, any> = {}; // eslint-disable-line @typescript-eslint/no-explicit-any

const createInvite = async (label: string, expiresInMs = 3600_000): Promise<string> => {
  const code = generateCode('MNT');
  await MentorInvite.create({ codeHash: hashCode(code), label, expiresAt: new Date(Date.now() + expiresInMs) });
  return code;
};

before(async () => {
  mongo = await MongoMemoryServer.create();
  await connectDB(mongo.getUri('nijatask_test'));
  await Promise.all([User.init(), MentorInvite.init()]);

  server = createApp().listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(async () => {
  server?.close();
  await disconnectDB();
  await mongo?.stop();
});

const register = (name: string, role: 'mentor' | 'mentee', code: string, password = 'Password123!') =>
  api('POST', '/auth/register', {
    fullName: name,
    email: `${name
      .normalize('NFD')
      .replace(/[^A-Za-z\s]/g, '')
      .toLowerCase()
      .trim()
      .replace(/\s+/g, '.')}@example.com`,
    password,
    role,
    code,
  });

describe('Mentor registration (one-time invite code)', () => {
  test('cannot become a mentor with a wrong code', async () => {
    const r = await register('Saxta Mentor', 'mentor', 'NIJA-MENTOR-2026');
    assert.equal(r.status, 400);
  });

  test('an expired code does not work', async () => {
    const code = await createInvite('Old', -1000);
    const r = await register('Gec Mentor', 'mentor', code);
    assert.equal(r.status, 400);
  });

  test('registration with a valid code creates a group code', async () => {
    const code = await createInvite('Mentor A');
    const r = await register('Mentor A', 'mentor', code.toLowerCase()); // lowercase is accepted too
    assert.equal(r.status, 201);
    assert.match(r.body.user.inviteCode, /^GRP-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    assert.equal(r.body.user.passwordHash, undefined);
    s.mentorA = r.body;
    s.inviteA = code;
  });

  test('the same invite code cannot be used twice', async () => {
    const r = await register('Mentor Klon', 'mentor', s.inviteA);
    assert.equal(r.status, 400);
  });

  test('ikinci mentor', async () => {
    const r = await register('Mentor B', 'mentor', await createInvite('Mentor B'));
    assert.equal(r.status, 201);
    s.mentorB = r.body;
  });

  test('registering again with the same email returns 409', async () => {
    const r = await register('Mentor B', 'mentor', await createInvite('x'));
    assert.equal(r.status, 409);
  });

  test('a wrong code does not reveal that the email is already registered', async () => {
    for (const role of ['mentor', 'mentee'] as const) {
      const r = await register('Mentor B', role, 'GRP-XXXX-XXXX');
      assert.equal(r.status, 400, role);
    }
  });
});

describe('Mentee joining and mentor approval', () => {
  test('a mentee joins with the code and is waiting for approval', async () => {
    const r = await register('Mentee One', 'mentee', s.mentorA.user.inviteCode);
    assert.equal(r.status, 201);
    assert.equal(r.body.user.mentorLinkStatus, 'pending');
    assert.equal(r.body.user.mentorName, 'Mentor A');
    s.m1 = r.body;

    const r2 = await register('Mentee Two', 'mentee', s.mentorB.user.inviteCode);
    s.m2 = r2.body;
    await api('POST', `/mentor/mentees/${s.m2.user.id}/approve`, undefined, s.mentorB.token);
  });

  test('a group task is created', async () => {
    const r = await api(
      'POST',
      '/tasks',
      { title: 'Group work', type: 'group', deadline: inHours(48) },
      s.mentorA.token
    );
    assert.equal(r.status, 201);
    s.groupTask = r.body;
  });

  test('a mentee waiting for approval does not see the mentor tasks', async () => {
    const r = await api('GET', '/tasks', undefined, s.m1.token);
    assert.equal(r.status, 200);
    assert.equal(r.body.length, 0);
    const st = await api('PATCH', `/tasks/${s.groupTask._id}/status`, { status: 'done' }, s.m1.token);
    assert.equal(st.status, 404);
  });

  test('the mentor sees a waiting mentee and approves them', async () => {
    const list = await api('GET', '/mentor/mentees', undefined, s.mentorA.token);
    assert.deepEqual(
      list.body.pending.map((m: { id: string }) => m.id),
      [s.m1.user.id]
    );
    const r = await api('POST', `/mentor/mentees/${s.m1.user.id}/approve`, undefined, s.mentorA.token);
    assert.equal(r.status, 200);
  });

  test('cannot approve a mentee of another mentor', async () => {
    const r = await api('POST', `/mentor/mentees/${s.m2.user.id}/approve`, undefined, s.mentorA.token);
    assert.equal(r.status, 404);
  });

  test('a mentee cannot access mentor endpoints', async () => {
    const r = await api('GET', '/mentor/mentees', undefined, s.m1.token);
    assert.equal(r.status, 403);
  });
});

describe('Task permissions', () => {
  test('an approved mentee sees the group task and starts working on it', async () => {
    const list = await api('GET', '/tasks', undefined, s.m1.token);
    assert.equal(list.body.length, 1);
    assert.equal(list.body[0].myProgress.status, 'todo');
    const r = await api('PATCH', `/tasks/${s.groupTask._id}/status`, { status: 'in_progress' }, s.m1.token);
    assert.equal(r.status, 200);
    assert.equal(r.body.status, 'in_progress');
  });

  test('a mentee cannot mark a mentor task as "done" themselves, they must submit it', async () => {
    const r = await api('PATCH', `/tasks/${s.groupTask._id}/status`, { status: 'done' }, s.m1.token);
    assert.equal(r.status, 400);
  });

  test('a mentee from ANOTHER group cannot touch a group task', async () => {
    const st = await api('PATCH', `/tasks/${s.groupTask._id}/status`, { status: 'done' }, s.m2.token);
    assert.equal(st.status, 404);
    const sub = await api('POST', `/tasks/${s.groupTask._id}/submit`, { submissionNote: 'hack' }, s.m2.token);
    assert.equal(sub.status, 404);
  });

  test('another mentor cannot write a submission record on a group task', async () => {
    const r = await api('POST', `/tasks/${s.groupTask._id}/submit`, { submissionNote: 'x' }, s.mentorB.token);
    assert.equal(r.status, 404);
  });

  test('a mentor cannot change the progress status of a group task', async () => {
    const r = await api('PATCH', `/tasks/${s.groupTask._id}/status`, { status: 'done' }, s.mentorA.token);
    assert.equal(r.status, 403);
  });

  test('a mentor cannot review the work of a mentee of another mentor', async () => {
    const bad = await api(
      'POST',
      `/tasks/${s.groupTask._id}/review`,
      { decision: 'approve', menteeId: s.m2.user.id },
      s.mentorA.token
    );
    assert.equal(bad.status, 400);
    const foreign = await api(
      'POST',
      `/tasks/${s.groupTask._id}/review`,
      { decision: 'approve', menteeId: s.m1.user.id },
      s.mentorB.token
    );
    assert.equal(foreign.status, 404);
  });

  test('a private task cannot be given to a mentee of another mentor', async () => {
    const r = await api(
      'POST',
      '/tasks',
      { title: 'Secret', type: 'private', deadline: inHours(24), assignedToId: s.m2.user.id },
      s.mentorA.token
    );
    assert.equal(r.status, 400);
  });

  test('only the assigned mentee sees a private task', async () => {
    const r = await api(
      'POST',
      '/tasks',
      { title: 'Private work', type: 'private', deadline: inHours(24), assignedToId: s.m1.user.id },
      s.mentorA.token
    );
    assert.equal(r.status, 201);
    s.privateTask = r.body;
    const m1 = await api('GET', '/tasks', undefined, s.m1.token);
    assert.ok(m1.body.some((t: { _id: string }) => t._id === s.privateTask._id));
    const m2 = await api('PATCH', `/tasks/${s.privateTask._id}/status`, { status: 'done' }, s.m2.token);
    assert.equal(m2.status, 404);
  });

  test('a mentee cannot edit or delete a mentor task', async () => {
    const e = await api('PATCH', `/tasks/${s.groupTask._id}`, { title: 'changed' }, s.m1.token);
    assert.equal(e.status, 403);
    const d = await api('DELETE', `/tasks/${s.groupTask._id}`, undefined, s.m1.token);
    assert.equal(d.status, 403);
  });

  test('a mentee cannot create group/private tasks, but can create personal ones', async () => {
    const g = await api('POST', '/tasks', { title: 'x', type: 'group', deadline: inHours(5) }, s.m1.token);
    assert.equal(g.status, 403);
    const p = await api('POST', '/tasks', { title: 'My own work', type: 'personal', deadline: inHours(5) }, s.m1.token);
    assert.equal(p.status, 201);
  });

  test('a mentee who joins later also appears in the mentor group list', async () => {
    const r = await register('Mentee Three', 'mentee', s.mentorA.user.inviteCode);
    s.m3 = r.body;
    await api('POST', `/mentor/mentees/${s.m3.user.id}/approve`, undefined, s.mentorA.token);
    const list = await api('GET', '/tasks', undefined, s.mentorA.token);
    const group = list.body.find((t: { _id: string }) => t._id === s.groupTask._id);
    const names = group.assignees.map((g: { mentee: { fullName: string } }) => g.mentee.fullName).sort();
    assert.deepEqual(names, ['Mentee One', 'Mentee Three']);
  });
});

describe('Submission and review flow', () => {
  test('cannot submit with an empty note', async () => {
    const r = await api('POST', `/tasks/${s.groupTask._id}/submit`, { submissionNote: '   ' }, s.m1.token);
    assert.equal(r.status, 400);
  });

  test('a mentee submits and the mentor gets a notification', async () => {
    const r = await api(
      'POST',
      `/tasks/${s.groupTask._id}/submit`,
      { submissionNote: 'https://docs.example.com/esse' },
      s.m1.token
    );
    assert.equal(r.status, 200);
    assert.equal(r.body.progress.status, 'submitted');
    assert.equal(r.body.progress.isLate, false);

    const n = await api('GET', '/notifications', undefined, s.mentorA.token);
    assert.ok(n.body.items.some((i: { type: string; taskId: string }) => i.type === 'task_submitted' && i.taskId === s.groupTask._id));
  });

  test('a mentor sees the submission; requesting changes requires a reason', async () => {
    const list = await api('GET', '/tasks', undefined, s.mentorA.token);
    const group = list.body.find((t: { _id: string }) => t._id === s.groupTask._id);
    const m1 = group.assignees.find((a: { mentee: { _id: string } }) => a.mentee._id === s.m1.user.id);
    assert.equal(m1.status, 'submitted');
    assert.equal(m1.submissionNote, 'https://docs.example.com/esse');

    const noReason = await api(
      'POST',
      `/tasks/${s.groupTask._id}/review`,
      { decision: 'request_changes', menteeId: s.m1.user.id },
      s.mentorA.token
    );
    assert.equal(noReason.status, 400);
  });

  test('a mentor requests changes, the mentee sees the feedback and history', async () => {
    const r = await api(
      'POST',
      `/tasks/${s.groupTask._id}/review`,
      { decision: 'request_changes', feedback: 'Expand the conclusion section', menteeId: s.m1.user.id },
      s.mentorA.token
    );
    assert.equal(r.status, 200);
    assert.equal(r.body.progress.status, 'changes_requested');

    const list = await api('GET', '/tasks', undefined, s.m1.token);
    const p = list.body.find((t: { _id: string }) => t._id === s.groupTask._id).myProgress;
    assert.equal(p.mentorFeedback, 'Expand the conclusion section');
    assert.deepEqual(
      p.history.map((h: { action: string }) => h.action),
      ['submitted', 'changes_requested']
    );

    const n = await api('GET', '/notifications', undefined, s.m1.token);
    assert.ok(n.body.items.some((i: { type: string }) => i.type === 'changes_requested'));
  });

  test('changes can only be requested for a submitted task', async () => {
    const r = await api(
      'POST',
      `/tasks/${s.groupTask._id}/review`,
      { decision: 'request_changes', feedback: 'again', menteeId: s.m1.user.id },
      s.mentorA.token
    );
    assert.equal(r.status, 409);
  });

  test('cannot approve a task that was not submitted', async () => {
    const r = await api(
      'POST',
      `/tasks/${s.groupTask._id}/review`,
      { decision: 'approve', menteeId: s.m1.user.id },
      s.mentorA.token
    );
    assert.equal(r.status, 409);
  });

  test('a mentee can submit again and withdraw', async () => {
    await api('POST', `/tasks/${s.groupTask._id}/submit`, { submissionNote: 'v2' }, s.m1.token);
    const w = await api('PATCH', `/tasks/${s.groupTask._id}/status`, { status: 'in_progress' }, s.m1.token);
    assert.equal(w.status, 200);
    const list = await api('GET', '/tasks', undefined, s.m1.token);
    const p = list.body.find((t: { _id: string }) => t._id === s.groupTask._id).myProgress;
    assert.equal(p.history.at(-1).action, 'withdrawn');
    assert.equal(p.submittedAt, null);
  });

  test('a mentor approves; an approved task is locked', async () => {
    await api('POST', `/tasks/${s.groupTask._id}/submit`, { submissionNote: 'v3' }, s.m1.token);
    const ok = await api(
      'POST',
      `/tasks/${s.groupTask._id}/review`,
      { decision: 'approve', feedback: 'Great work', menteeId: s.m1.user.id },
      s.mentorA.token
    );
    assert.equal(ok.status, 200);
    assert.equal(ok.body.progress.status, 'done');

    const again = await api('POST', `/tasks/${s.groupTask._id}/submit`, { submissionNote: 'v4' }, s.m1.token);
    assert.equal(again.status, 409);
    const st = await api('PATCH', `/tasks/${s.groupTask._id}/status`, { status: 'todo' }, s.m1.token);
    assert.equal(st.status, 409);
  });

  test('review also works on a private task without menteeId', async () => {
    await api('POST', `/tasks/${s.privateTask._id}/submit`, { submissionNote: 'ready' }, s.m1.token);
    const r = await api('POST', `/tasks/${s.privateTask._id}/review`, { decision: 'approve' }, s.mentorA.token);
    assert.equal(r.status, 200);
    assert.equal(r.body.progress.status, 'done');
  });

  test('a submission after the deadline is marked as "late"', async () => {
    const t = await api(
      'POST',
      '/tasks',
      { title: 'Rush work', type: 'private', deadline: inHours(1), assignedToId: s.m1.user.id },
      s.mentorA.token
    );
    await Task.updateOne({ _id: t.body._id }, { $set: { deadline: new Date(Date.now() - 3600_000) } });
    const r = await api('POST', `/tasks/${t.body._id}/submit`, { submissionNote: 'gec oldu' }, s.m1.token);
    assert.equal(r.body.progress.isLate, true);
    s.lateTask = t.body;
  });

  test('the progress report counts only approved work as "done"', async () => {
    const r = await api('GET', '/tasks/mentees-progress', undefined, s.mentorA.token);
    const m1 = r.body.find((m: { menteeId: string }) => m.menteeId === s.m1.user.id);
    assert.equal(m1.totalTasks, 3); // group + 2 private
    assert.equal(m1.doneTasks, 2);
    assert.equal(m1.awaitingReview, 1);
    assert.equal(m1.lateSubmissions, 1); // the "Rush work" above
    assert.equal(m1.completionRate, 67);
  });

  test('a personal task is completed freely', async () => {
    const p = await api('POST', '/tasks', { title: 'Kitab oxu', type: 'personal', deadline: inHours(30) }, s.m1.token);
    const r = await api('PATCH', `/tasks/${p.body._id}/status`, { status: 'done' }, s.m1.token);
    assert.equal(r.status, 200);
  });
});

describe('Notifications and reminders', () => {
  test('a mentee gets a notification when a new task is assigned', async () => {
    const n = await api('GET', '/notifications', undefined, s.m1.token);
    assert.ok(n.body.items.some((i: { type: string; taskId: string }) => i.type === 'task_assigned' && i.taskId === s.privateTask._id));
    assert.ok(n.body.unreadCount > 0);
  });

  test('a join request reaches the mentor as a notification', async () => {
    const n = await api('GET', '/notifications', undefined, s.mentorA.token);
    assert.ok(n.body.items.some((i: { type: string }) => i.type === 'join_request'));
  });

  test('cannot mark another user notification as read; marking all as read works', async () => {
    const mine = await api('GET', '/notifications', undefined, s.m1.token);
    const foreign = await api('POST', `/notifications/${mine.body.items[0].id}/read`, undefined, s.m2.token);
    assert.equal(foreign.status, 404);

    const all = await api('POST', '/notifications/read-all', undefined, s.m1.token);
    assert.equal(all.status, 200);
    const after = await api('GET', '/notifications', undefined, s.m1.token);
    assert.equal(after.body.unreadCount, 0);
  });

  test('a reminder is sent once when less than 24 hours remain to the deadline', async () => {
    const t = await api('POST', '/tasks', { title: 'Urgent report', type: 'group', deadline: inHours(3) }, s.mentorA.token);
    // Mentee Three has already submitted: they must not get a reminder
    await api('POST', `/tasks/${t.body._id}/submit`, { submissionNote: 'ready' }, s.m3.token);

    const first = await runDeadlineReminders();
    assert.ok(first >= 1);
    const second = await runDeadlineReminders();
    assert.equal(second, 0);

    const m1 = await api('GET', '/notifications', undefined, s.m1.token);
    const m1Reminders = m1.body.items.filter((i: { type: string; taskId: string }) => i.type === 'deadline_soon' && i.taskId === t.body._id);
    assert.equal(m1Reminders.length, 1);
    const m3 = await api('GET', '/notifications', undefined, s.m3.token);
    assert.ok(!m3.body.items.some((i: { type: string; taskId: string }) => i.type === 'deadline_soon' && i.taskId === t.body._id));
    s.urgentTask = t.body;
  });

  test('external scheduler: triggers reminders only with the correct key', async () => {
    const call = (auth?: string) =>
      fetch(`${base}/api/internal/reminders`, { method: 'POST', headers: auth ? { Authorization: auth } : {} });
    assert.equal((await call()).status, 404);
    assert.equal((await call('Bearer wrong-secret')).status, 404);
    assert.equal((await call(process.env.CRON_SECRET)).status, 404); // "Bearer " olmadan

    const t = await api('POST', '/tasks', { title: 'Cron check', type: 'personal', deadline: inHours(2) }, s.m1.token);
    const ok = await call(`Bearer ${process.env.CRON_SECRET}`);
    assert.equal(ok.status, 200);
    assert.ok((await ok.json()).sent >= 1);
    const again = await call(`Bearer ${process.env.CRON_SECRET}`);
    assert.equal((await again.json()).sent, 0);

    const n = await api('GET', '/notifications', undefined, s.m1.token);
    assert.equal(n.body.items.filter((i: { type: string; taskId: string }) => i.type === 'deadline_soon' && i.taskId === t.body._id).length, 1);
  });

  test('when the deadline changes, mentees are notified and a reminder is possible again', async () => {
    const r = await api('PATCH', `/tasks/${s.urgentTask._id}`, { deadline: inHours(5) }, s.mentorA.token);
    assert.equal(r.status, 200);
    const m1 = await api('GET', '/notifications', undefined, s.m1.token);
    assert.ok(m1.body.items.some((i: { type: string; taskId: string }) => i.type === 'deadline_changed' && i.taskId === s.urgentTask._id));
    const again = await runDeadlineReminders();
    assert.ok(again >= 1);
  });

  test('deleting a task also deletes its notifications', async () => {
    await api('DELETE', `/tasks/${s.urgentTask._id}`, undefined, s.mentorA.token);
    const m1 = await api('GET', '/notifications', undefined, s.m1.token);
    assert.ok(!m1.body.items.some((i: { taskId: string }) => i.taskId === s.urgentTask._id));
  });
});

describe('Input validation', () => {
  test('a deadline without a time zone is rejected', async () => {
    const r = await api('POST', '/tasks', { title: 'x', type: 'personal', deadline: '2030-01-01T10:00' }, s.m1.token);
    assert.equal(r.status, 400);
  });

  test('a past deadline is rejected', async () => {
    const r = await api('POST', '/tasks', { title: 'x', type: 'personal', deadline: inHours(-5) }, s.m1.token);
    assert.equal(r.status, 400);
  });

  test('a past deadline is rejected on edit', async () => {
    const t = await api('POST', '/tasks', { title: 'y', type: 'personal', deadline: inHours(5) }, s.m1.token);
    const r = await api('PATCH', `/tasks/${t.body._id}`, { deadline: inHours(-5) }, s.m1.token);
    assert.equal(r.status, 400);
  });

  test('an email sent as an object (NoSQL injection attempt) returns 400', async () => {
    const r = await api('POST', '/auth/login', { email: { $ne: null }, password: 'x' });
    assert.equal(r.status, 400);
  });

  test('malformed JSON returns 400', async () => {
    const r = await api('POST', '/auth/login', '{bad json');
    assert.equal(r.status, 400);
  });

  test('an invalid ID returns 400', async () => {
    const r = await api('PATCH', '/tasks/abc/status', { status: 'done' }, s.m1.token);
    assert.equal(r.status, 400);
  });

  test('registration with a short password fails', async () => {
    const r = await register('Short Password', 'mentee', s.mentorA.user.inviteCode, '123');
    assert.equal(r.status, 400);
  });
});

describe('Code renewal and removing a mentee', () => {
  test('the old group code stops working after it is renewed', async () => {
    const old = s.mentorA.user.inviteCode;
    const r = await api('POST', '/mentor/invite-code/rotate', undefined, s.mentorA.token);
    assert.equal(r.status, 200);
    assert.notEqual(r.body.inviteCode, old);
    const reg = await register('Late Mentee', 'mentee', old);
    assert.equal(reg.status, 400);
    s.newInviteA = r.body.inviteCode;
  });

  test('a removed mentee no longer sees the mentor tasks', async () => {
    const r = await api('DELETE', `/mentor/mentees/${s.m1.user.id}`, undefined, s.mentorA.token);
    assert.equal(r.status, 200);
    const list = await api('GET', '/tasks', undefined, s.m1.token);
    assert.ok(list.body.every((t: { type: string }) => t.type === 'personal'));
    const me = await api('GET', '/auth/me', undefined, s.m1.token);
    assert.equal(me.body.mentorLinkStatus, 'none');
  });

  test('a mentee can send a join request again with the new code', async () => {
    const r = await api('POST', '/auth/join-mentor', { code: s.newInviteA }, s.m1.token);
    assert.equal(r.status, 200);
    assert.equal(r.body.mentorLinkStatus, 'pending');
  });

  test('when a mentee switches to another mentor, the old mentor gets a notification', async () => {
    const r = await api('POST', '/auth/join-mentor', { code: s.mentorB.user.inviteCode }, s.m1.token);
    assert.equal(r.status, 200);
    const n = await api('GET', '/notifications', undefined, s.mentorA.token);
    assert.ok(n.body.items.some((i: { type: string }) => i.type === 'mentee_left'));
  });

  test('the migration restores missing progress documents', async () => {
    await TaskProgress.deleteOne({ taskId: s.groupTask._id, menteeId: s.m3.user.id });
    await runMigrations();
    assert.ok(await TaskProgress.exists({ taskId: s.groupTask._id, menteeId: s.m3.user.id }));
  });
});

describe('Session and password', () => {
  test('a wrong password returns 401, a nonexistent email gets the same response', async () => {
    const a = await api('POST', '/auth/login', { email: 'mentor.a@example.com', password: 'wrong-password' });
    const b = await api('POST', '/auth/login', { email: 'missing@example.com', password: 'wrong-password' });
    assert.equal(a.status, 401);
    assert.deepEqual(a.body, b.body);
  });

  test('a forged token is rejected', async () => {
    const forged = s.mentorA.token.slice(0, -4) + 'AAAA';
    const r = await api('GET', '/auth/me', undefined, forged);
    assert.equal(r.status, 401);
  });

  test('a token older than one day is renewed on use', async () => {
    const fresh = await api('GET', '/auth/me', undefined, s.mentorA.token);
    assert.equal(fresh.headers.get('x-renewed-token'), null);

    const u = await User.findById(s.mentorA.user.id);
    assert.ok(u);
    const iat = Math.floor(Date.now() / 1000) - 2 * 24 * 3600;
    const old = jwt.sign({ tv: u.tokenVersion, iat }, env.jwtSecret, { subject: u.id, expiresIn: '30d', algorithm: 'HS256' });
    const r = await api('GET', '/auth/me', undefined, old);
    assert.equal(r.status, 200);
    const renewed = r.headers.get('x-renewed-token');
    assert.ok(renewed && renewed !== old);
    assert.ok((jwt.decode(renewed) as { iat: number }).iat > iat);
    assert.equal((await api('GET', '/auth/me', undefined, renewed)).status, 200);

    // An expired token is not renewed
    const expired = jwt.sign({ tv: u.tokenVersion, iat: iat - 31 * 24 * 3600 }, env.jwtSecret, { subject: u.id, expiresIn: '30d', algorithm: 'HS256' });
    assert.equal((await api('GET', '/auth/me', undefined, expired)).status, 401);
  });

  test('after a password change the old token becomes invalid', async () => {
    const r = await api(
      'POST',
      '/auth/change-password',
      { currentPassword: 'Password123!', newPassword: 'NewPassword456!' },
      s.mentorB.token
    );
    assert.equal(r.status, 200);
    const old = await api('GET', '/auth/me', undefined, s.mentorB.token);
    assert.equal(old.status, 401);
    const fresh = await api('GET', '/auth/me', undefined, r.body.token);
    assert.equal(fresh.status, 200);
  });

  test('a user signed in with a temporary password cannot continue without changing it', async () => {
    await User.updateOne({ _id: s.m3.user.id }, { $set: { mustChangePassword: true } });
    const r = await api('GET', '/tasks', undefined, s.m3.token);
    assert.equal(r.status, 403);
    assert.equal(r.body.code, 'PASSWORD_CHANGE_REQUIRED');
  });

  test('500 responses contain no internal error details', async () => {
    const r = await api('GET', '/missing');
    assert.equal(r.status, 404);
    assert.deepEqual(Object.keys(r.body), ['message']);
  });
});

describe('Coordinator and mentor tools (decline/removal notifications, switching mentee, deactivated account)', () => {
  const notes = async (token: string) => (await api('GET', '/notifications', undefined, token)).body.items as { type: string }[];

  test('setup: a mentor and 3 mentees', async () => {
    const mentor = await register('Mentor Ce', 'mentor', await createInvite('Mentor Ce'));
    assert.equal(mentor.status, 201);
    s.mc = mentor.body;
    for (const key of ['ca', 'cb', 'cc'] as const) {
      const r = await register(`Mentee ${key.toUpperCase()}x`, 'mentee', mentor.body.user.inviteCode);
      assert.equal(r.status, 201);
      s[key] = r.body;
    }
    for (const key of ['ca', 'cb']) {
      const r = await api('POST', `/mentor/mentees/${s[key].user.id}/approve`, undefined, s.mc.token);
      assert.equal(r.status, 200);
    }
  });

  test('a declined mentee gets a notification', async () => {
    const r = await api('POST', `/mentor/mentees/${s.cc.user.id}/reject`, undefined, s.mc.token);
    assert.equal(r.status, 200);
    assert.ok((await notes(s.cc.token)).some((n) => n.type === 'join_rejected'));
  });

  test('the mentee of a private task is changed and the new mentee gets a notification', async () => {
    const t = await api('POST', '/tasks', { title: 'Private work', type: 'private', assignedToId: s.ca.user.id, deadline: inHours(30) }, s.mc.token);
    assert.equal(t.status, 201);
    s.ctask = t.body;
    const r = await api('PATCH', `/tasks/${t.body._id}`, { assignedToId: s.cb.user.id }, s.mc.token);
    assert.equal(r.status, 200);
    const aTasks = await api('GET', '/tasks', undefined, s.ca.token);
    assert.ok(!aTasks.body.some((x: { _id: string }) => x._id === t.body._id));
    const bTasks = await api('GET', '/tasks', undefined, s.cb.token);
    assert.ok(bTasks.body.some((x: { _id: string }) => x._id === t.body._id));
    assert.ok((await notes(s.cb.token)).some((n) => n.type === 'task_assigned'));
  });

  test('the mentee of a submitted private task cannot be changed (409)', async () => {
    const sub = await api('POST', `/tasks/${s.ctask._id}/submit`, { submissionNote: 'link' }, s.cb.token);
    assert.equal(sub.status, 200);
    const r = await api('PATCH', `/tasks/${s.ctask._id}`, { assignedToId: s.ca.user.id }, s.mc.token);
    assert.equal(r.status, 409);
  });

  test('the mentee of a group task cannot be changed (400)', async () => {
    const t = await api('POST', '/tasks', { title: 'Group work', type: 'group', deadline: inHours(30) }, s.mc.token);
    const r = await api('PATCH', `/tasks/${t.body._id}`, { assignedToId: s.ca.user.id }, s.mc.token);
    assert.equal(r.status, 400);
  });

  test('a mentee removed from the group gets a notification', async () => {
    const r = await api('DELETE', `/mentor/mentees/${s.ca.user.id}`, undefined, s.mc.token);
    assert.equal(r.status, 200);
    assert.ok((await notes(s.ca.token)).some((n) => n.type === 'removed_from_group'));
  });

  test('signing in with a deactivated account returns 403, and the group code of a deactivated mentor cannot be joined', async () => {
    await User.updateOne({ _id: s.cc.user.id }, { $set: { deactivatedAt: new Date() } });
    const login = await api('POST', '/auth/login', { email: s.cc.user.email, password: 'Password123!' });
    assert.equal(login.status, 403);

    await User.updateOne({ _id: s.mc.user.id }, { $set: { deactivatedAt: new Date() } });
    const join = await api('POST', '/auth/join-mentor', { code: s.mc.user.inviteCode }, s.ca.token);
    assert.equal(join.status, 400);
  });
});

describe('Selected mentees, weekly series, comments, archive', () => {
  const notes = async (token: string) =>
    (await api('GET', '/notifications', undefined, token)).body.items as { type: string; taskId?: string }[];
  const ids = (r: Res) => (r.body as { _id: string }[]).map((t) => t._id);

  test('setup: a mentor and 3 approved mentees', async () => {
    const mentor = await register('Mentor Ne', 'mentor', await createInvite('Mentor Ne'));
    s.mn = mentor.body;
    for (const key of ['na', 'nb', 'nc'] as const) {
      s[key] = (await register(`Mentee ${key.toUpperCase()}y`, 'mentee', mentor.body.user.inviteCode)).body;
      const r = await api('POST', `/mentor/mentees/${s[key].user.id}/approve`, undefined, s.mn.token);
      assert.equal(r.status, 200);
    }
  });

  test('a group task is visible only to the selected mentees', async () => {
    const t = await api('POST', '/tasks',
      { title: 'Selected work', type: 'group', memberIds: [s.na.user.id, s.nb.user.id], deadline: inHours(30) }, s.mn.token);
    assert.equal(t.status, 201);
    assert.equal(t.body.memberIds.length, 2);
    s.sub = t.body;

    assert.ok(ids(await api('GET', '/tasks', undefined, s.na.token)).includes(t.body._id));
    assert.ok(!ids(await api('GET', '/tasks', undefined, s.nc.token)).includes(t.body._id));

    const mine = await api('GET', '/tasks', undefined, s.mn.token);
    const people = mine.body.find((x: { _id: string }) => x._id === t.body._id).assignees.map((a: { mentee: { _id: string } }) => a.mentee._id);
    assert.deepEqual(people.sort(), [s.na.user.id, s.nb.user.id].sort());

    assert.ok((await notes(s.na.token)).some((n) => n.type === 'task_assigned'));
    assert.ok(!(await notes(s.nc.token)).some((n) => n.taskId === t.body._id));
  });

  test('an unselected mentee cannot submit, and the mentor cannot review them', async () => {
    const r = await api('POST', `/tasks/${s.sub._id}/submit`, { submissionNote: 'link' }, s.nc.token);
    assert.ok(r.status === 403 || r.status === 404);
    const rv = await api('POST', `/tasks/${s.sub._id}/review`, { menteeId: s.nc.user.id, decision: 'approve' }, s.mn.token);
    assert.ok(rv.status >= 400);
  });

  test('the progress report does not count the task for an unselected mentee', async () => {
    const r = await api('GET', '/tasks/mentees-progress', undefined, s.mn.token);
    const by = (id: string) => r.body.find((m: { menteeId: string }) => m.menteeId === id);
    assert.equal(by(s.nc.user.id).totalTasks + 1, by(s.na.user.id).totalTasks);
  });

  test('works correctly with a mentee of another mentor or when the whole group is selected', async () => {
    const bad = await api('POST', '/tasks', { title: 'X', type: 'group', memberIds: [s.mc.user.id], deadline: inHours(30) }, s.mn.token);
    assert.equal(bad.status, 400);
    const all = await api('POST', '/tasks',
      { title: 'Everyone', type: 'group', memberIds: [s.na.user.id, s.nb.user.id, s.nc.user.id], deadline: inHours(30) }, s.mn.token);
    assert.equal(all.status, 201);
    assert.deepEqual(all.body.memberIds, []);
  });

  test('a weekly series creates N tasks and sends one notification', async () => {
    const before = (await notes(s.nc.token)).length;
    const r = await api('POST', '/tasks', { title: 'Report', type: 'group', repeatWeeks: 3, deadline: inHours(30) }, s.mn.token);
    assert.equal(r.status, 201);
    assert.equal(r.body.length, 3);
    assert.deepEqual(r.body.map((t: { title: string }) => t.title), ['Report (1/3)', 'Report (2/3)', 'Report (3/3)']);
    const gap = new Date(r.body[1].deadline).getTime() - new Date(r.body[0].deadline).getTime();
    assert.equal(gap, 7 * 24 * 3600_000);
    assert.equal((await notes(s.nc.token)).length, before + 1);
    const bad = await api('POST', '/tasks', { title: 'X', type: 'group', repeatWeeks: 20, deadline: inHours(30) }, s.mn.token);
    assert.equal(bad.status, 400);
  });

  test('a mentee writes a comment, the mentor gets a notification and replies', async () => {
    const c = await api('POST', `/tasks/${s.sub._id}/comments`, { text: 'I have a question' }, s.na.token);
    assert.equal(c.status, 201);
    assert.equal(c.body.comments.length, 1);
    assert.equal(c.body.comments[0].fromMentee, true);
    assert.ok((await notes(s.mn.token)).some((n) => n.type === 'comment'));

    const noTarget = await api('POST', `/tasks/${s.sub._id}/comments`, { text: 'Cavab' }, s.mn.token);
    assert.equal(noTarget.status, 400);
    const reply = await api('POST', `/tasks/${s.sub._id}/comments`, { text: 'Cavab', menteeId: s.na.user.id }, s.mn.token);
    assert.equal(reply.status, 201);
    assert.equal(reply.body.comments.length, 2);
    assert.equal(reply.body.comments[1].fromMentee, false);
    assert.ok((await notes(s.na.token)).some((n) => n.type === 'comment'));

    const mine = await api('GET', '/tasks', undefined, s.na.token);
    assert.equal(mine.body.find((x: { _id: string }) => x._id === s.sub._id).myProgress.comments.length, 2);
  });

  test('comment view time: recorded for the author and for the side that says "read"; an outsider mentee cannot write', async () => {
    const t = await api('POST', '/tasks', { title: 'View test', type: 'group', memberIds: [s.na.user.id], deadline: inHours(30) }, s.mn.token);
    const id = t.body._id;
    const mine = async () => (await api('GET', '/tasks', undefined, s.na.token)).body.find((x: { _id: string }) => x._id === id).myProgress;
    assert.equal((await mine()).menteeSeenAt, null);

    // The mentor writes: the mentor view time is recorded, the mentee view stays empty (there is a new comment)
    const c = await api('POST', `/tasks/${id}/comments`, { text: 'How is it going?', menteeId: s.na.user.id }, s.mn.token);
    assert.equal(c.status, 201);
    assert.ok(c.body.mentorSeenAt);
    assert.equal(c.body.menteeSeenAt, null);

    // The mentee opens it: the view time is after the last comment
    const seen = await api('POST', `/tasks/${id}/comments/seen`, {}, s.na.token);
    assert.equal(seen.status, 200);
    assert.ok(new Date(seen.body.menteeSeenAt).getTime() >= new Date(c.body.comments[0].at).getTime());
    assert.equal((await mine()).menteeSeenAt, seen.body.menteeSeenAt);

    // The mentee must be shown to the mentor; a mentee not on the task gets no permission
    assert.equal((await api('POST', `/tasks/${id}/comments/seen`, {}, s.mn.token)).status, 400);
    assert.equal((await api('POST', `/tasks/${id}/comments/seen`, { menteeId: s.na.user.id }, s.mn.token)).status, 200);
    const stranger = await api('POST', `/tasks/${id}/comments/seen`, {}, s.nc.token);
    assert.ok(stranger.status === 403 || stranger.status === 404);
  });

  test('a mentee not on the task cannot comment; an empty comment is rejected', async () => {
    const r = await api('POST', `/tasks/${s.sub._id}/comments`, { text: 'Hello' }, s.nc.token);
    assert.ok(r.status === 403 || r.status === 404);
    const m = await api('POST', `/tasks/${s.sub._id}/comments`, { text: 'Hello', menteeId: s.nc.user.id }, s.mn.token);
    assert.ok(m.status >= 400);
    const empty = await api('POST', `/tasks/${s.sub._id}/comments`, { text: '  ' }, s.na.token);
    assert.equal(empty.status, 400);
  });

  test('a completed task older than 14 days goes to the archive', async () => {
    const p = await api('POST', '/tasks', { title: 'Old work', type: 'personal', deadline: inHours(30) }, s.na.token);
    await api('PATCH', `/tasks/${p.body._id}/status`, { status: 'done' }, s.na.token);
    await Task.updateOne({ _id: p.body._id }, { $set: { deadline: new Date(Date.now() - 20 * 24 * 3600_000) } });

    const list = await api('GET', '/tasks', undefined, s.na.token);
    assert.ok(!ids(list).includes(p.body._id));
    assert.equal(list.headers.get('x-archived-count'), '1');
    const arch = await api('GET', '/tasks?archive=1', undefined, s.na.token);
    assert.deepEqual(ids(arch), [p.body._id]);
  });
});

describe('Files: upload permission, task material, submission file', () => {
  // No requests to the real Cloudinary: a fake storage keeps the "uploaded" files in memory
  const uploaded = new Map<string, { bytes: number; format: string; kind: string; createdAt: Date }>();
  const destroyed: string[] = [];
  const real = { ...storage };

  before(() => {
    Object.assign(storage, {
      enabled: true,
      signUpload: (publicId: string, kind: string) => ({ uploadUrl: `https://upload.test/${kind}`, fields: { public_id: publicId, signature: 'sig' } }),
      inspect: async (publicId: string) => uploaded.get(publicId) ?? null,
      list: async (prefix: string, kind: string) =>
        [...uploaded].filter(([id, f]) => id.startsWith(prefix) && f.kind === kind).map(([publicId, f]) => ({ publicId, createdAt: f.createdAt })),
      url: (publicId: string, _k: string, _f: string, download = false) => `https://files.test/${publicId}${download ? '?dl=1' : ''}`,
      destroy: async (publicId: string) => {
        destroyed.push(publicId);
        uploaded.delete(publicId);
      },
    });
  });
  after(() => Object.assign(storage, real));

  /** Gets a signature and "uploads" the file (writes to the fake storage) */
  const upload = async (token: string, name: string, mime: string, bytes: number, format = name.split('.').pop()!) => {
    const r = await api('POST', '/uploads/sign', { name, size: bytes, mime }, token);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    uploaded.set(r.body.publicId, { bytes, format: format === 'jpeg' ? 'jpg' : format, kind: r.body.kind, createdAt: new Date() });
    return { publicId: r.body.publicId as string, kind: r.body.kind as string, name };
  };

  test('setup: a mentor, 2 mentees and a mentee from another group', async () => {
    const mentor = await register('Mentor Fa', 'mentor', await createInvite('Mentor Fa'));
    s.mf = mentor.body;
    for (const key of ['fa', 'fb'] as const) {
      s[key] = (await register(`Mentee ${key.toUpperCase()}z`, 'mentee', mentor.body.user.inviteCode)).body;
      await api('POST', `/mentor/mentees/${s[key].user.id}/approve`, undefined, s.mf.token);
    }
    const other = await register('Mentor Fo', 'mentor', await createInvite('Mentor Fo'));
    s.fo = (await register('Mentee Foz', 'mentee', other.body.user.inviteCode)).body;
    await api('POST', `/mentor/mentees/${s.fo.user.id}/approve`, undefined, other.body.token);
    const cfg = await api('GET', '/uploads/config', undefined, s.fa.token);
    assert.equal(cfg.body.enabled, true);
    assert.equal(cfg.body.maxFiles, 5);
  });

  test('a disallowed file, a mismatched MIME and a large size are rejected', async () => {
    const exe = await api('POST', '/uploads/sign', { name: 'setup.exe', size: 100, mime: 'application/x-msdownload' }, s.mf.token);
    assert.equal(exe.status, 400);
    const fake = await api('POST', '/uploads/sign', { name: 'image.png', size: 100, mime: 'text/html' }, s.mf.token);
    assert.equal(fake.status, 400);
    const big = await api('POST', '/uploads/sign', { name: 'video.mp4', size: 80 * 1024 * 1024, mime: 'video/mp4' }, s.mf.token);
    assert.equal(big.status, 400);
    assert.match(big.body.message, /50 MB/);
    const ok = await api('POST', '/uploads/sign', { name: 'Plan.PDF', size: 2048, mime: 'application/pdf' }, s.mf.token);
    assert.equal(ok.status, 200);
    assert.equal(ok.body.kind, 'raw');
    assert.ok(ok.body.publicId.startsWith(`nijatask/${s.mf.user.id}/`) && ok.body.publicId.endsWith('.pdf'));
  });

  test('a mentor attaches material to a task; only group mentees see the link', async () => {
    const pdf = await upload(s.mf.token, 'Plan.pdf', 'application/pdf', 4000);
    const img = await upload(s.mf.token, 'sample.jpg', 'image/jpeg', 9000);
    const t = await api('POST', '/tasks', { title: 'Work with material', type: 'group', deadline: inHours(30), attachments: [pdf, img] }, s.mf.token);
    assert.equal(t.status, 201, JSON.stringify(t.body));
    assert.equal(t.body.attachments.length, 2);
    assert.equal(t.body.attachments[0].size, 4000);
    s.ftask = t.body;

    const mine = await api('GET', '/tasks', undefined, s.fa.token);
    const seen = mine.body.find((x: { _id: string }) => x._id === t.body._id);
    assert.equal(seen.attachments[1].url, `https://files.test/${img.publicId}`);
    assert.equal(seen.attachments[1].downloadUrl, `https://files.test/${img.publicId}?dl=1`);

    const stranger = await api('GET', '/tasks', undefined, s.fo.token);
    assert.ok(!stranger.body.some((x: { _id: string }) => x._id === t.body._id));
  });

  test('a file of another user, a file that was not uploaded, a fake format and too many files cannot be attached', async () => {
    const theirs = await upload(s.fa.token, 'mentee.pdf', 'application/pdf', 100);
    const steal = await api('PATCH', `/tasks/${s.ftask._id}`, { attachments: [theirs] }, s.mf.token);
    assert.equal(steal.status, 400);

    const missing = await api('PATCH', `/tasks/${s.ftask._id}`,
      { attachments: [{ publicId: `nijatask/${s.mf.user.id}/missing.pdf`, kind: 'raw', name: 'missing.pdf' }] }, s.mf.token);
    assert.equal(missing.status, 400);

    const disguised = await upload(s.mf.token, 'image.png', 'image/png', 100, 'gif');
    const bad = await api('PATCH', `/tasks/${s.ftask._id}`, { attachments: [disguised] }, s.mf.token);
    assert.equal(bad.status, 400);
    assert.ok(destroyed.includes(disguised.publicId));

    const many = [];
    for (let i = 0; i < 6; i++) many.push(await upload(s.mf.token, `f${i}.pdf`, 'application/pdf', 10));
    const tooMany = await api('PATCH', `/tasks/${s.ftask._id}`, { attachments: many }, s.mf.token);
    assert.equal(tooMany.status, 400);
  });

  test('a mentor removes one material: the file is deleted from Cloudinary, the rest is unchanged', async () => {
    const keep = s.ftask.attachments[0];
    const drop = s.ftask.attachments[1];
    const r = await api('PATCH', `/tasks/${s.ftask._id}`, { attachments: [keep] }, s.mf.token);
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.attachments.map((a: { publicId: string }) => a.publicId), [keep.publicId]);
    assert.ok(destroyed.includes(drop.publicId));
    assert.ok(!destroyed.includes(keep.publicId));
  });

  test('a mentee submits with a file only; the mentor sees the file, another mentee does not', async () => {
    const empty = await api('POST', `/tasks/${s.ftask._id}/submit`, { submissionNote: '' }, s.fa.token);
    assert.equal(empty.status, 400);

    const vid = await upload(s.fa.token, 'presentation.mp4', 'video/mp4', 20 * 1024 * 1024);
    const sub = await api('POST', `/tasks/${s.ftask._id}/submit`, { submissionNote: '', attachments: [vid] }, s.fa.token);
    assert.equal(sub.status, 200, JSON.stringify(sub.body));
    assert.equal(sub.body.progress.attachments[0].kind, 'video');

    const mentorView = await api('GET', '/tasks', undefined, s.mf.token);
    const row = mentorView.body
      .find((x: { _id: string }) => x._id === s.ftask._id)
      .assignees.find((a: { mentee: { _id: string } }) => a.mentee._id === s.fa.user.id);
    assert.equal(row.attachments[0].url, `https://files.test/${vid.publicId}`);

    const peer = await api('GET', '/tasks', undefined, s.fb.token);
    const peerTask = peer.body.find((x: { _id: string }) => x._id === s.ftask._id);
    assert.equal(peerTask.myProgress.attachments.length, 0);
  });

  test('a mentee from another group cannot attach a file to a submission', async () => {
    const f = await upload(s.fo.token, 'work.pdf', 'application/pdf', 100);
    const r = await api('POST', `/tasks/${s.ftask._id}/submit`, { attachments: [f] }, s.fo.token);
    assert.ok(r.status === 403 || r.status === 404);
  });

  test('deleting a task deletes material and submission files', async () => {
    const taskFile = s.ftask.attachments[0].publicId;
    const mentee = await api('GET', '/tasks', undefined, s.fa.token);
    const menteeFile = mentee.body.find((x: { _id: string }) => x._id === s.ftask._id).myProgress.attachments[0].publicId;
    const r = await api('DELETE', `/tasks/${s.ftask._id}`, undefined, s.mf.token);
    assert.equal(r.status, 200);
    assert.ok(destroyed.includes(taskFile));
    assert.ok(destroyed.includes(menteeFile));
  });

  test('series copies share the file: when one is deleted, the file stays', async () => {
    const pdf = await upload(s.mf.token, 'seriya.pdf', 'application/pdf', 100);
    const r = await api('POST', '/tasks', { title: 'Seriya', type: 'group', repeatWeeks: 2, deadline: inHours(30), attachments: [pdf] }, s.mf.token);
    assert.equal(r.status, 201);
    await api('DELETE', `/tasks/${r.body[0]._id}`, undefined, s.mf.token);
    assert.ok(!destroyed.includes(pdf.publicId));
    await api('DELETE', `/tasks/${r.body[1]._id}`, undefined, s.mf.token);
    assert.ok(destroyed.includes(pdf.publicId));
  });

  test('an unapproved mentee cannot get a signature; one user cannot get more than 100 signatures an hour', async () => {
    const mentor = await register('Mentor Lim', 'mentor', await createInvite('Mentor Lim'));
    const pending = await register('Mentee Pending', 'mentee', mentor.body.user.inviteCode);
    const sign = (token: string) => api('POST', '/uploads/sign', { name: 'a.pdf', size: 10, mime: 'application/pdf' }, token);
    assert.equal((await sign(pending.body.token)).status, 403);

    for (let i = 0; i < 100; i++) assert.equal((await sign(mentor.body.token)).status, 200);
    const over = await sign(mentor.body.token);
    assert.equal(over.status, 429);
    assert.match(over.body.message, /in an hour/);
    // The limit is per user: another mentor keeps getting signatures
    assert.equal((await sign(s.mf.token)).status, 200);
  });

  test('the scheduler deletes unattached files older than 24 hours and leaves attached and fresh files alone', async () => {
    const old = new Date(Date.now() - 25 * 3600_000);
    const orphan = await upload(s.mf.token, 'yetim.pdf', 'application/pdf', 100);
    const fresh = await upload(s.mf.token, 'teze.pdf', 'application/pdf', 100);
    const kept = await upload(s.mf.token, 'bagli.pdf', 'application/pdf', 100);
    const t = await api('POST', '/tasks', { title: 'Attached file', type: 'personal', deadline: inHours(30), attachments: [kept] }, s.mf.token);
    assert.equal(t.status, 201);
    uploaded.get(orphan.publicId)!.createdAt = old;
    uploaded.get(kept.publicId)!.createdAt = old;

    const call = (auth?: string) =>
      fetch(`${base}/api/internal/cleanup-files`, { method: 'POST', headers: auth ? { Authorization: auth } : {} });
    assert.equal((await call()).status, 404);
    assert.equal((await call('Bearer wrong')).status, 404);
    const r = await call(`Bearer ${process.env.CRON_SECRET}`);
    assert.equal(r.status, 200);
    assert.ok((await r.json()).deleted >= 1);
    assert.ok(destroyed.includes(orphan.publicId));
    assert.ok(!destroyed.includes(fresh.publicId));
    assert.ok(!destroyed.includes(kept.publicId));
  });

  test('the signature returns 503 when the service is not configured', async () => {
    storage.enabled = false;
    try {
      const r = await api('POST', '/uploads/sign', { name: 'a.pdf', size: 10, mime: 'application/pdf' }, s.mf.token);
      assert.equal(r.status, 503);
      assert.equal((await api('GET', '/uploads/config', undefined, s.mf.token)).body.enabled, false);
    } finally {
      storage.enabled = true;
    }
  });
});

describe('Push notifications (Web Push)', () => {
  // No requests to a real push service: a fake sender keeps the calls in memory
  const sent: { endpoint: string; msg: PushMessage }[] = [];
  const real = { ...pusher };
  const fcm = (id: string) => `https://fcm.googleapis.com/fcm/send/${id}`;
  const keys = { p256dh: 'BPk', auth: 'au' };
  /** notify sends the push without awaiting it; we wait briefly for the result */
  const settle = async (check: () => boolean | Promise<boolean>) => {
    for (let i = 0; i < 50 && !(await check()); i++) await new Promise((r) => setTimeout(r, 10));
  };

  before(() => {
    Object.assign(pusher, {
      enabled: true,
      publicKey: 'test-public-key',
      send: async (target: { endpoint: string }, msg: PushMessage) => {
        if (target.endpoint.endsWith('/dead')) throw Object.assign(new Error('gone'), { statusCode: 410 });
        sent.push({ endpoint: target.endpoint, msg });
      },
    });
  });
  after(() => Object.assign(pusher, real));

  test('setup: a mentor and an approved mentee', async () => {
    s.pm = (await register('Mentor Pu', 'mentor', await createInvite('Mentor Pu'))).body;
    s.pa = (await register('Mentee Pa', 'mentee', s.pm.user.inviteCode)).body;
    await api('POST', `/mentor/mentees/${s.pa.user.id}/approve`, undefined, s.pm.token);
    const cfg = await api('GET', '/push/config', undefined, s.pa.token);
    assert.deepEqual(cfg.body, { enabled: true, publicKey: 'test-public-key' });
  });

  test('only https addresses of known push services are accepted (SSRF)', async () => {
    for (const endpoint of ['http://fcm.googleapis.com/x', 'https://127.0.0.1/x', 'https://evil.test/fcm.googleapis.com', 'https://fcm.googleapis.com.evil.test/x', 'https://fcm.googleapis.com:8443/x']) {
      const r = await api('POST', '/push/subscriptions', { endpoint, keys }, s.pa.token);
      assert.equal(r.status, 400, endpoint);
    }
    assert.equal(await PushSubscription.countDocuments(), 0);
  });

  test('a push goes to the mentee device when a task is assigned; a dead subscription is removed', async () => {
    assert.equal((await api('POST', '/push/subscriptions', { endpoint: fcm('pa'), keys }, s.pa.token)).status, 201);
    assert.equal((await api('POST', '/push/subscriptions', { endpoint: fcm('dead'), keys }, s.pa.token)).status, 201);

    const t = await api('POST', '/tasks', { title: 'Esse yaz', type: 'group', deadline: inHours(30) }, s.pm.token);
    assert.equal(t.status, 201);
    await settle(async () => sent.length > 0 && (await PushSubscription.countDocuments({ endpoint: fcm('dead') })) === 0);

    const got = sent.find((x) => x.endpoint === fcm('pa'));
    assert.ok(got, 'push was not sent');
    // The title says what happened and does not repeat the app name (iOS adds "from NijaTask")
    assert.equal(got.msg.title, 'New group task');
    assert.equal(got.msg.body, '"Esse yaz"');
    assert.equal(got.msg.url, `/?task=${t.body._id}`);
    assert.equal(await PushSubscription.countDocuments({ endpoint: fcm('dead') }), 0);
  });

  test('each notification type has its own title; the body does not repeat the title', async () => {
    assert.equal((await api('POST', '/push/subscriptions', { endpoint: fcm('pm'), keys }, s.pm.token)).status, 201);
    const last = async (endpoint: string, n: number) => {
      await settle(() => sent.filter((x) => x.endpoint === endpoint).length >= n);
      return sent.filter((x) => x.endpoint === endpoint)[n - 1]?.msg;
    };
    const count = (endpoint: string) => sent.filter((x) => x.endpoint === endpoint).length;

    let n = count(fcm('pa'));
    const t = await api('POST', '/tasks', { title: 'Plan', type: 'private', assignedToId: s.pa.user.id, deadline: inHours(30) }, s.pm.token);
    assert.equal(t.status, 201);
    assert.deepEqual(await last(fcm('pa'), ++n), { title: 'New private task', body: '"Plan"', url: `/?task=${t.body._id}` });

    let m = count(fcm('pm'));
    assert.equal((await api('POST', `/tasks/${t.body._id}/submit`, { submissionNote: 'Ready' }, s.pa.token)).status, 200);
    assert.deepEqual(await last(fcm('pm'), ++m), { title: 'New submission', body: 'Mentee Pa: "Plan"', url: `/?task=${t.body._id}` });

    const review = { decision: 'request_changes', menteeId: s.pa.user.id, feedback: 'Bir az da' };
    assert.equal((await api('POST', `/tasks/${t.body._id}/review`, review, s.pm.token)).status, 200);
    assert.deepEqual(await last(fcm('pa'), ++n), { title: 'Changes requested', body: '"Plan"', url: `/?task=${t.body._id}` });

    assert.equal((await api('POST', `/tasks/${t.body._id}/comments`, { text: 'I have a question' }, s.pa.token)).status, 201);
    assert.deepEqual(await last(fcm('pm'), ++m), { title: 'New comment', body: 'Mentee Pa · "Plan": I have a question', url: `/?task=${t.body._id}` });

    assert.ok(sent.every((x) => !x.msg.title.includes('NijaTask')));
  });

  test('when another account registers in the same browser, the subscription moves to it; deleting removes only your own subscription', async () => {
    await api('POST', '/push/subscriptions', { endpoint: fcm('pa'), keys }, s.pm.token);
    const sub = await PushSubscription.findOne({ endpoint: fcm('pa') });
    assert.equal(String(sub?.userId), s.pm.user.id);

    await api('DELETE', '/push/subscriptions', { endpoint: fcm('pa') }, s.pa.token);
    assert.equal(await PushSubscription.countDocuments({ endpoint: fcm('pa') }), 1);
    await api('DELETE', '/push/subscriptions', { endpoint: fcm('pa') }, s.pm.token);
    assert.equal(await PushSubscription.countDocuments({ endpoint: fcm('pa') }), 0);
  });

  test('the subscription returns 503 when the service is not configured', async () => {
    pusher.enabled = false;
    try {
      const r = await api('POST', '/push/subscriptions', { endpoint: fcm('x'), keys }, s.pa.token);
      assert.equal(r.status, 503);
    } finally {
      pusher.enabled = true;
    }
  });
});

describe('Password reset: one-time code from the mentor', () => {
  const email = (body: { user: { email: string } }) => body.user.email;
  const reset = (e: string, code: string, newPassword = 'NewPassword456!') =>
    api('POST', '/auth/reset-password', { email: e, code, newPassword });
  const issue = (menteeId: string, token: string) => api('POST', `/mentor/mentees/${menteeId}/reset-code`, undefined, token);

  test('setup: two mentors, an approved mentee', async () => {
    s.rm = (await register('Mentor Re', 'mentor', await createInvite('Mentor Re'))).body;
    s.rx = (await register('Mentor Rx', 'mentor', await createInvite('Mentor Rx'))).body;
    s.ra = (await register('Mentee Ra', 'mentee', s.rm.user.inviteCode)).body;
    await api('POST', `/mentor/mentees/${s.ra.user.id}/approve`, undefined, s.rm.token);
  });

  test('only the mentor of that mentee can create the code', async () => {
    assert.equal((await issue(s.ra.user.id, s.rx.token)).status, 404);
    assert.equal((await issue(s.ra.user.id, s.ra.token)).status, 403);
  });

  test('a mentor creates a code, the mentee is notified; the new password is set with the code and old sessions are closed', async () => {
    const r = await issue(s.ra.user.id, s.rm.token);
    assert.equal(r.status, 201);
    assert.match(r.body.code, /^RST-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    const n = await api('GET', '/notifications', undefined, s.ra.token);
    assert.equal(n.body.items[0].type, 'password_reset');

    // Wrong email or wrong code: same response
    const wrongEmail = await reset('missing@example.com', r.body.code);
    const wrongCode = await reset(email(s.ra), 'RST-AAAA-AAAA');
    assert.equal(wrongEmail.status, 400);
    assert.equal(wrongCode.status, 400);
    assert.equal(wrongEmail.body.message, wrongCode.body.message);
    assert.equal((await reset(email(s.ra), r.body.code, 'short')).status, 400);

    // Lowercase and spaces are accepted too
    const ok = await reset(email(s.ra), ` ${r.body.code.toLowerCase()} `);
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.ok(ok.body.token);
    assert.equal((await api('GET', '/auth/me', undefined, s.ra.token)).status, 401);
    assert.equal((await api('POST', '/auth/login', { email: email(s.ra), password: 'NewPassword456!' })).status, 200);
    // The code is single-use
    assert.equal((await reset(email(s.ra), r.body.code, 'OtherPass789!')).status, 400);
    s.ra.token = ok.body.token;
  });

  test('the code burns after 5 wrong attempts', async () => {
    const r = await issue(s.ra.user.id, s.rm.token);
    for (let i = 0; i < 5; i++) assert.equal((await reset(email(s.ra), 'RST-AAAA-AAAA')).status, 400);
    assert.equal((await reset(email(s.ra), r.body.code)).status, 400);
  });

  test('an expired code is not accepted; a new code replaces the old one', async () => {
    const first = await issue(s.ra.user.id, s.rm.token);
    const second = await issue(s.ra.user.id, s.rm.token);
    assert.equal((await reset(email(s.ra), first.body.code)).status, 400);

    await User.updateOne({ _id: s.ra.user.id }, { $set: { resetCodeExpiresAt: new Date(Date.now() - 1000) } });
    assert.equal((await reset(email(s.ra), second.body.code)).status, 400);
  });
});

describe('Backup', () => {
  test('export → delete → import restores the database with its types', async () => {
    const usersBefore = await User.countDocuments();
    const tasksBefore = await Task.countDocuments();
    const sample = await Task.findOne().lean();
    assert.ok(sample && usersBefore > 0 && tasksBefore > 0);

    const { data, counts } = await exportDatabase();
    assert.equal(counts.users, usersBefore);
    assert.equal(readBackup(data).meta.counts.tasks, tasksBefore);

    await User.deleteMany({});
    await Task.deleteMany({});
    assert.equal((await api('POST', '/auth/login', { email: s.ra.user.email, password: 'NewPassword456!' })).status, 401);

    const restored = await importDatabase(data);
    assert.equal(restored.users, usersBefore);
    assert.equal(await Task.countDocuments(), tasksBefore);

    const back = await Task.findById(sample._id).lean();
    assert.ok(back);
    assert.ok(back.deadline instanceof Date);
    assert.equal(back.deadline.getTime(), sample.deadline.getTime());
    assert.ok(back.creatorId instanceof mongoose.Types.ObjectId);
    assert.ok(back.creatorId.equals(sample.creatorId));
    assert.equal((await api('POST', '/auth/login', { email: s.ra.user.email, password: 'NewPassword456!' })).status, 200);
  });

  test('a corrupted file is rejected', () => {
    assert.throws(() => readBackup(Buffer.from('hello')), /NijaTask backup/);
  });
});

describe('update-user script', () => {
  test('validates and changes name and email; does nothing without --yes', async () => {
    const a = (await register('Wrong Name', 'mentor', await createInvite('Wrong Name'))).body;
    const b = (await register('Other Mentor', 'mentor', await createInvite('Other Mentor'))).body;
    const oldEmail = a.user.email;

    const preview = await updateUser(oldEmail, { fullName: '  Sam Lee ', email: 'SAM.LEE@example.com' }, false);
    assert.deepEqual(preview.map((c) => c.to), ['Sam Lee', 'sam.lee@example.com']);
    assert.equal((await User.findById(a.user.id))?.fullName, 'Wrong Name');

    await assert.rejects(updateUser(oldEmail, { email: b.user.email }, true), /already used by another account/);
    await assert.rejects(updateUser(oldEmail, { email: 'invalid' }, true), /not valid/);
    await assert.rejects(updateUser(oldEmail, { fullName: '   ' }, true), /Enter your full name/);
    await assert.rejects(updateUser('missing@example.com', { fullName: 'Priya Shah' }, true), /No user found/);

    await updateUser(oldEmail, { fullName: 'Sam Lee', email: 'sam.lee@example.com' }, true);
    const me = await api('GET', '/auth/me', undefined, a.token);
    assert.equal(me.status, 200);
    assert.equal(me.body.fullName, 'Sam Lee');
    assert.equal((await api('POST', '/auth/login', { email: 'sam.lee@example.com', password: 'Password123!' })).status, 200);
    assert.deepEqual(await updateUser('sam.lee@example.com', { fullName: 'Sam Lee' }, true), []);
  });
});

describe('Operational stability: health, error reporting, CORS, parallel decision, comment limit', () => {
  test('setup: a mentor and 2 approved mentees', async () => {
    const mentor = await register('Mentor Op', 'mentor', await createInvite('Mentor Op'));
    s.mop = mentor.body;
    for (const key of ['opa', 'opb'] as const) {
      s[key] = (await register(`Mentee ${key.toUpperCase()}x`, 'mentee', mentor.body.user.inviteCode)).body;
      await api('POST', `/mentor/mentees/${s[key].user.id}/approve`, undefined, s.mop.token);
    }
  });

  test('the health check also reports the database connection', async () => {
    const r = await api('GET', '/health');
    assert.equal(r.status, 200);
    assert.equal(r.body.db, 'ok');
  });

  test('a browser error is accepted, an invalid format returns 400', async () => {
    assert.equal((await api('POST', '/client-errors', { message: 'TypeError: x', url: '/' })).status, 204);
    assert.equal((await api('POST', '/client-errors', { message: 5 })).status, 400);
  });

  test('no CORS header is sent for a disallowed origin', async () => {
    const evil = await fetch(`${base}/api/health`, { headers: { Origin: 'https://evil.example' } });
    assert.equal(evil.headers.get('access-control-allow-origin'), null);
    const ok = await fetch(`${base}/api/health`, { headers: { Origin: env.clientOrigins[0] } });
    assert.equal(ok.headers.get('access-control-allow-origin'), env.clientOrigins[0]);
  });

  test('when a mentor approval and a mentee withdrawal arrive at once, only one succeeds', async () => {
    const t = await api('POST', '/tasks', { title: 'Paralel', type: 'private', assignedToId: s.opa.user.id, deadline: inHours(30) }, s.mop.token);
    for (let round = 0; round < 5; round++) {
      assert.equal((await api('POST', `/tasks/${t.body._id}/submit`, { submissionNote: `attempt ${round}` }, s.opa.token)).status, 200);
      const [review, withdraw] = await Promise.all([
        api('POST', `/tasks/${t.body._id}/review`, { decision: 'request_changes', feedback: 'fix it' }, s.mop.token),
        api('PATCH', `/tasks/${t.body._id}/status`, { status: 'in_progress' }, s.opa.token),
      ]);
      assert.deepEqual([review.status, withdraw.status].sort(), [200, 409], `round ${round}`);
    }
  });

  test('a withdrawal that arrives after the mentor requested changes gets 409 (the late side of the race)', async () => {
    const t = await api('POST', '/tasks', { title: 'Late withdrawal', type: 'private', assignedToId: s.opa.user.id, deadline: inHours(30) }, s.mop.token);
    assert.equal((await api('POST', `/tasks/${t.body._id}/submit`, { submissionNote: 'work' }, s.opa.token)).status, 200);
    assert.equal((await api('POST', `/tasks/${t.body._id}/review`, { decision: 'request_changes', feedback: 'fix it' }, s.mop.token)).status, 200);
    const late = await api('PATCH', `/tasks/${t.body._id}/status`, { status: 'in_progress' }, s.opa.token);
    assert.equal(late.status, 409);
    const mine = await api('GET', '/tasks', undefined, s.opa.token);
    const row = mine.body.find((x: { _id: string }) => x._id === t.body._id);
    assert.equal(row.myProgress.status, 'changes_requested');
    // The mentee fixes it and can submit again
    assert.equal((await api('POST', `/tasks/${t.body._id}/submit`, { submissionNote: 'fixed' }, s.opa.token)).status, 200);
  });

  test('when the comment count exceeds 100, the oldest is dropped', async () => {
    const t = await api('POST', '/tasks', { title: 'Many comments', type: 'private', assignedToId: s.opb.user.id, deadline: inHours(30) }, s.mop.token);
    const old = Array.from({ length: 100 }, (_, i) => ({ by: s.opb.user.id, text: `comment ${i}`, at: new Date(Date.now() - (100 - i) * 1000) }));
    await TaskProgress.updateOne({ taskId: t.body._id, menteeId: s.opb.user.id }, { $set: { comments: old } });
    const r = await api('POST', `/tasks/${t.body._id}/comments`, { text: 'newest' }, s.opb.token);
    assert.equal(r.status, 201);
    assert.equal(r.body.comments.length, 100);
    assert.equal(r.body.comments[0].text, 'comment 1');
    assert.equal(r.body.comments.at(-1).text, 'newest');
    s.opbTask = t.body;
  });

  test('a mentee removed from the group cannot comment or mark as "read"', async () => {
    assert.equal((await api('DELETE', `/mentor/mentees/${s.opb.user.id}`, undefined, s.mop.token)).status, 200);
    const comment = await api('POST', `/tasks/${s.opbTask._id}/comments`, { text: 'hello' }, s.opb.token);
    const seen = await api('POST', `/tasks/${s.opbTask._id}/comments/seen`, {}, s.opb.token);
    assert.equal(comment.status, 404);
    assert.equal(seen.status, 404);
  });
});

describe('Coordinator scripts (in a separate process, on the test database)', () => {
  /** Runs the script like a real CLI; MONGO_URI is passed explicitly so the real database from .env is never used */
  const runScript = async (file: string, args: string[]) => {
    const { execFile } = await import('node:child_process');
    const uri = mongo.getUri('nijatask_test');
    assert.match(uri, /^mongodb:\/\/127\.0\.0\.1/);
    return new Promise<{ code: number; out: string }>((resolve) => {
      execFile(process.execPath, ['--import', 'tsx', `src/scripts/${file}`, ...args], { env: { ...process.env, MONGO_URI: uri } }, (err, stdout, stderr) =>
        resolve({ code: err ? Number(err.code ?? 1) : 0, out: stdout + stderr })
      );
    });
  };

  test('setup: two mentors and a mentee', async () => {
    s.sa = (await register('Mentor Sa', 'mentor', await createInvite('Mentor Sa'))).body;
    s.sb = (await register('Mentor Sb', 'mentor', await createInvite('Mentor Sb'))).body;
    s.sm = (await register('Mentee Smx', 'mentee', s.sa.user.inviteCode)).body;
    await api('POST', `/mentor/mentees/${s.sm.user.id}/approve`, undefined, s.sa.token);
  });

  test('transfer-mentees: the mentee moves to the new mentor as approved', async () => {
    const r = await runScript('transferMentees.ts', ['--mentee', s.sm.user.email, '--to', s.sb.user.email]);
    assert.equal(r.code, 0, r.out);
    const list = await api('GET', '/mentor/mentees', undefined, s.sb.token);
    assert.ok(list.body.approved.some((m: { id: string }) => m.id === s.sm.user.id));
    assert.ok(!(await api('GET', '/mentor/mentees', undefined, s.sa.token)).body.approved.some((m: { id: string }) => m.id === s.sm.user.id));
  });

  test('transfer-mentees: a demo account is refused as source or target', async () => {
    const demo = await User.create({ fullName: 'Demo M', email: 'cli.demo@example.com', role: 'mentor', inviteCode: 'GRP-CLID-EMOA', isDemo: true });
    const pupil = await User.create({ fullName: 'Demo P', email: 'cli.pupil@example.com', role: 'mentee', mentorId: demo._id, mentorLinkStatus: 'approved', isDemo: true });
    for (const args of [
      ['--mentee', s.sm.user.email, '--to', demo.email],
      ['--mentee', pupil.email, '--to', s.sa.user.email],
      ['--from', demo.email, '--to', s.sa.user.email],
      ['--from', s.sb.user.email, '--to', demo.email],
    ]) {
      const r = await runScript('transferMentees.ts', args);
      assert.notEqual(r.code, 0, r.out);
      assert.match(r.out, /demo account/i);
    }
    assert.ok((await User.findById(pupil._id))!.mentorId!.equals(demo._id));
    assert.equal(String((await User.findById(s.sm.user.id))!.mentorId), s.sb.user.id);
    await User.deleteMany({ _id: { $in: [demo._id, pupil._id] } });
  });

  test('deactivate-user: a mentor with mentees is not deactivated; a deactivated mentee loses their session immediately', async () => {
    const blocked = await runScript('deactivateUser.ts', ['--email', s.sb.user.email]);
    assert.notEqual(blocked.code, 0);
    assert.match(blocked.out, /has \d+ mentee/);

    const r = await runScript('deactivateUser.ts', ['--email', s.sm.user.email]);
    assert.equal(r.code, 0, r.out);
    assert.equal((await api('GET', '/auth/me', undefined, s.sm.token)).status, 401);
    assert.equal((await api('POST', '/auth/login', { email: s.sm.user.email, password: 'Password123!' })).status, 403);
  });

  test('delete-user: does nothing without --yes; with confirmation the user and their tasks are deleted', async () => {
    const t = await api('POST', '/tasks', { title: 'To delete', type: 'personal', deadline: inHours(30) }, s.sa.token);
    const preview = await runScript('deleteUser.ts', ['--email', s.sa.user.email]);
    assert.equal(preview.code, 0, preview.out);
    assert.ok(await User.exists({ _id: s.sa.user.id }));

    const r = await runScript('deleteUser.ts', ['--email', s.sa.user.email, '--yes']);
    assert.equal(r.code, 0, r.out);
    assert.equal(await User.exists({ _id: s.sa.user.id }), null);
    assert.equal(await Task.exists({ _id: t.body._id }), null);
  });
});

describe('Submissions shared with the group: who sees what', () => {
  const uploaded = new Map<string, { bytes: number; format: string }>();
  const real = { ...storage };
  before(() => {
    Object.assign(storage, {
      enabled: true,
      signUpload: (publicId: string, kind: string) => ({ uploadUrl: `https://upload.test/${kind}`, fields: { public_id: publicId } }),
      inspect: async (publicId: string) => uploaded.get(publicId) ?? null,
      url: (publicId: string, _k: string, _f: string, download = false, ttlS = 7200) => `https://files.test/${publicId}?ttl=${ttlS}${download ? '&dl=1' : ''}`,
    });
  });
  after(() => Object.assign(storage, real));

  const upload = async (token: string, name: string) => {
    const r = await api('POST', '/uploads/sign', { name, size: 3000, mime: 'application/pdf' }, token);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    uploaded.set(r.body.publicId, { bytes: 3000, format: 'pdf' });
    return { publicId: r.body.publicId as string, kind: r.body.kind as string, name };
  };
  const shared = (taskId: string, token: string) => api('GET', `/tasks/${taskId}/shared`, undefined, token);
  const approve = (taskId: string, menteeId: string) => api('POST', `/tasks/${taskId}/review`, { menteeId, decision: 'approve' }, s.sh.token);

  test('setup: a mentor, 4 mentees, a mentee from another group', async () => {
    s.sh = (await register('Mentor Sh', 'mentor', await createInvite('Mentor Sh'))).body;
    for (const key of ['sha', 'shb', 'shc', 'shd'] as const) {
      s[key] = (await register(`Mentee ${key.toUpperCase()}q`, 'mentee', s.sh.user.inviteCode)).body;
      await api('POST', `/mentor/mentees/${s[key].user.id}/approve`, undefined, s.sh.token);
    }
    s.sho = (await register('Mentor Sho', 'mentor', await createInvite('Mentor Sho'))).body;
    s.shx = (await register('Mentee Shxq', 'mentee', s.sho.user.inviteCode)).body;
    await api('POST', `/mentor/mentees/${s.shx.user.id}/approve`, undefined, s.sho.token);

    const t = await api('POST', '/tasks', { title: 'Esse', type: 'group', deadline: inHours(30) }, s.sh.token);
    assert.equal(t.body.allowSharing, true);
    s.shTask = t.body;
  });

  test('sharing is off by default and only possible on group tasks', async () => {
    const plain = await api('POST', `/tasks/${s.shTask._id}/submit`, { submissionNote: 'B work' }, s.shb.token);
    assert.equal(plain.body.progress.shareWithGroup, false);
    assert.equal((await api('PATCH', `/tasks/${s.shTask._id}/status`, { status: 'in_progress' }, s.shb.token)).status, 200);

    const priv = await api('POST', '/tasks', { title: 'Private', type: 'private', assignedToId: s.shd.user.id, deadline: inHours(30) }, s.sh.token);
    assert.equal((await api('POST', `/tasks/${priv.body._id}/submit`, { submissionNote: 'x', shareWithGroup: true }, s.shd.token)).status, 400);
    assert.equal((await api('PATCH', `/tasks/${priv.body._id}/share`, { share: true }, s.shd.token)).status, 400);
    assert.equal((await api('POST', '/tasks', { title: 'Personal', type: 'personal', deadline: inHours(30), allowSharing: true }, s.shd.token)).status, 400);

    const closed = await api('POST', '/tasks', { title: 'Closed', type: 'group', deadline: inHours(30), allowSharing: false }, s.sh.token);
    assert.equal((await api('POST', `/tasks/${closed.body._id}/submit`, { submissionNote: 'x', shareWithGroup: true }, s.shd.token)).status, 400);
    assert.equal((await api('POST', `/tasks/${closed.body._id}/submit`, { submissionNote: 'x' }, s.shd.token)).status, 200);
    assert.equal((await api('PATCH', `/tasks/${closed.body._id}/share`, { share: true }, s.shd.token)).status, 400);
  });

  test('a mentee who has not submitted cannot share', async () => {
    assert.equal((await api('PATCH', `/tasks/${s.shTask._id}/share`, { share: true }, s.shc.token)).status, 409);
  });

  test('shared work becomes visible only after the mentor approves it', async () => {
    const file = await upload(s.sha.token, 'esse.pdf');
    const r = await api('POST', `/tasks/${s.shTask._id}/submit`, { submissionNote: 'Essay by A', attachments: [file], shareWithGroup: true }, s.sha.token);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.progress.shareWithGroup, true);
    assert.equal((await api('POST', `/tasks/${s.shTask._id}/submit`, { submissionNote: 'B work' }, s.shb.token)).status, 200);

    assert.deepEqual((await shared(s.shTask._id, s.shb.token)).body, []);
    await api('POST', `/tasks/${s.shTask._id}/comments`, { text: 'SECRET COMMENT', menteeId: s.sha.user.id }, s.sh.token);
    assert.equal((await api('POST', `/tasks/${s.shTask._id}/review`, { menteeId: s.sha.user.id, decision: 'approve', feedback: 'SECRET FEEDBACK' }, s.sh.token)).status, 200);
    assert.equal((await shared(s.shTask._id, s.shb.token)).body.length, 1);
  });

  test('the response has only allowed fields: no feedback, comments, history or email', async () => {
    const r = await shared(s.shTask._id, s.shb.token);
    const [item] = r.body;
    assert.deepEqual(Object.keys(item).sort(), ['attachments', 'author', 'submissionNote', 'submittedAt']);
    assert.deepEqual(Object.keys(item.author).sort(), ['fullName', 'id']);
    assert.equal(item.author.id, s.sha.user.id);
    assert.equal(item.submissionNote, 'Essay by A');
    assert.equal(item.attachments.length, 1);
    assert.match(item.attachments[0].url, /ttl=900/);
    const raw = JSON.stringify(r.body);
    for (const secret of ['SECRET FEEDBACK', 'SECRET COMMENT', s.sha.user.email, 'history', 'mentorFeedback', 'isLate', 'SeenAt']) {
      assert.ok(!raw.includes(secret), secret);
    }
  });

  test('a mentee who has not yet submitted their own work also sees approved shared work', async () => {
    const own = (await api('GET', '/tasks', undefined, s.shc.token)).body.find((t: { _id: string }) => t._id === s.shTask._id);
    assert.equal(own.myProgress.status, 'todo');
    const r = await shared(s.shTask._id, s.shc.token);
    assert.deepEqual(r.body.map((x: { author: { id: string } }) => x.author.id), [s.sha.user.id]);
  });

  test('there is no "pick an example" feature', async () => {
    assert.equal((await api('POST', `/tasks/${s.shTask._id}/feature`, { menteeId: s.sha.user.id, featured: true }, s.sh.token)).status, 404);
  });

  test('own work, unshared and unapproved work do not appear in the list', async () => {
    assert.deepEqual((await shared(s.shTask._id, s.sha.token)).body, []);
    assert.equal((await approve(s.shTask._id, s.shb.user.id)).status, 200); // not shared
    assert.equal((await api('POST', `/tasks/${s.shTask._id}/submit`, { submissionNote: 'C work', shareWithGroup: true }, s.shc.token)).status, 200);
    assert.equal(
      (await api('POST', `/tasks/${s.shTask._id}/review`, { menteeId: s.shc.user.id, decision: 'request_changes', feedback: 'fix it' }, s.sh.token)).status,
      200
    );
    const ids = (await shared(s.shTask._id, s.shd.token)).body.map((x: { author: { id: string } }) => x.author.id);
    assert.deepEqual(ids, [s.sha.user.id]);
    // The mentor also sees only shared and approved work
    assert.deepEqual((await shared(s.shTask._id, s.sh.token)).body.map((x: { author: { id: string } }) => x.author.id), [s.sha.user.id]);
  });

  test('another group, another mentor and a mentee not on the task see nothing', async () => {
    assert.equal((await shared(s.shTask._id, s.shx.token)).status, 404);
    assert.equal((await shared(s.shTask._id, s.sho.token)).status, 404);
    const subset = await api('POST', '/tasks', { title: 'Selected ones', type: 'group', deadline: inHours(30), memberIds: [s.sha.user.id, s.shb.user.id] }, s.sh.token);
    assert.equal((await shared(subset.body._id, s.shd.token)).status, 404);
  });

  test('the general task list has no submissions of other mentees', async () => {
    const list = await api('GET', '/tasks', undefined, s.shb.token);
    assert.ok(!JSON.stringify(list.body).includes('Essay by A'));
  });

  test('when sharing is stopped it is hidden immediately and comes back when re-enabled', async () => {
    const off = await api('PATCH', `/tasks/${s.shTask._id}/share`, { share: false }, s.sha.token);
    assert.equal(off.status, 200);
    assert.equal(off.body.progress.shareWithGroup, false);
    assert.deepEqual((await shared(s.shTask._id, s.shb.token)).body, []);
    assert.equal((await api('PATCH', `/tasks/${s.shTask._id}/share`, { share: true }, s.sha.token)).status, 200);
    const back = await shared(s.shTask._id, s.shb.token);
    assert.equal(back.body.length, 1);
  });

  test('when a mentor turns off sharing on a task, it is hidden from everyone and comes back when re-enabled', async () => {
    assert.equal((await api('PATCH', `/tasks/${s.shTask._id}`, { allowSharing: false }, s.sh.token)).status, 200);
    assert.deepEqual((await shared(s.shTask._id, s.shb.token)).body, []);
    assert.equal((await api('PATCH', `/tasks/${s.shTask._id}`, { allowSharing: true }, s.sh.token)).status, 200);
    assert.equal((await shared(s.shTask._id, s.shb.token)).body.length, 1);
  });

  test('the work of an author removed from the group is hidden; the removed mentee gets 404', async () => {
    assert.equal((await api('DELETE', `/mentor/mentees/${s.sha.user.id}`, undefined, s.sh.token)).status, 200);
    assert.deepEqual((await shared(s.shTask._id, s.shb.token)).body, []);
    assert.equal((await shared(s.shTask._id, s.sha.token)).status, 404);
  });
});

describe('demo mode is off by default', () => {
  test('GET /auth/options says disabled; POST /auth/demo and /internal/reset-demo are 404 even with the cron secret', async () => {
    const info = await api('GET', '/auth/options');
    assert.equal(info.status, 200);
    assert.equal(info.body.demo, false);
    assert.equal((await api('GET', '/auth/demo')).status, 404);
    assert.equal((await api('POST', '/auth/demo', { role: 'mentor' })).status, 404);
    const reset = await fetch(`${base}/api/internal/reset-demo`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.CRON_SECRET}` },
    });
    assert.equal(reset.status, 404);
    assert.ok((await User.countDocuments()) > 0, 'nothing was wiped');
  });
});

describe('reset-all script (in a separate process, on the test database, last)', () => {
  // Cloudinary keys are passed empty: even if .env has real keys, the test never touches real files
  const runReset = async (args: string[]) => {
    const { execFile } = await import('node:child_process');
    const uri = mongo.getUri('nijatask_test');
    assert.match(uri, /^mongodb:\/\/127\.0\.0\.1/);
    const env = { ...process.env, MONGO_URI: uri, CLOUDINARY_CLOUD_NAME: '', CLOUDINARY_API_KEY: '', CLOUDINARY_API_SECRET: '' };
    return new Promise<{ code: number; out: string }>((resolve) => {
      execFile(process.execPath, ['--import', 'tsx', 'src/scripts/resetAll.ts', ...args], { env }, (err, stdout, stderr) =>
        resolve({ code: err ? Number(err.code ?? 1) : 0, out: stdout + stderr })
      );
    });
  };

  test('without --confirm it only shows counts and deletes nothing', async () => {
    const users = await User.countDocuments();
    assert.ok(users > 0);
    const r = await runReset([]);
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /Database: mongodb:\/\/127\.0\.0\.1:\d+\/nijatask_test/);
    assert.match(r.out, new RegExp(`users: ${users}`));
    assert.match(r.out, /Nothing was deleted/);
    assert.equal(await User.countDocuments(), users);
  });

  test('it does not delete with a wrong database name', async () => {
    const r = await runReset(['--confirm', 'nijatask']);
    assert.notEqual(r.code, 0);
    assert.match(r.out, /does not match/);
    assert.ok((await User.countDocuments()) > 0);
  });

  test('with the right name it empties all collections, indexes remain', async () => {
    const r = await runReset(['--confirm', 'nijatask_test']);
    assert.equal(r.code, 0, r.out);
    for (const model of [User, Task, TaskProgress, Notification, MentorInvite]) {
      assert.equal(await model.countDocuments(), 0, model.modelName);
    }
    const idx = await User.collection.indexes();
    assert.ok(idx.some((i) => i.key.email === 1 && i.unique), 'the email unique index must remain');
  });
});
