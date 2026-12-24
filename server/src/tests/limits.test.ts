/**
 * The caps that keep one person, or a rush of sign-ups, from filling the free database. Google is a fake.
 */
import './setupGoogle';
import { after, afterEach, before, describe, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { connectDB, disconnectDB } from '../config/db';
import { env } from '../config/env';
import { LIMITS } from '../config/limits';
import { createApp } from '../app';
import { signToken } from '../middleware/auth';
import Notification from '../models/Notification';
import Task from '../models/Task';
import TaskProgress, { COMMENT_LIMIT, HISTORY_LIMIT } from '../models/TaskProgress';
import User from '../models/User';
import { database, databaseFull } from '../services/capacity';
import { google, type GoogleProfile } from '../services/google';
import { closeGroup } from '../services/groups';
import { notify } from '../services/notifications';
import { HttpError } from '../utils/http';
import { startWithLimits } from './helpers';

let mongo: MongoMemoryServer;
let server: Server;
let base = '';

const realVerify = google.verify;
const profiles = new Map<string, GoogleProfile>();
const credentialFor = (sub: string): string => {
  profiles.set(sub, { sub, email: `${sub}@example.com`, name: 'Google Person' });
  return sub;
};

const api = async (method: string, path: string, body?: unknown, token?: string) => {
  const res = await fetch(`${base}/api${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
};

let count = 0;
const person = async (extra: Record<string, unknown> = {}) => {
  const n = ++count;
  const user = await User.create({ fullName: `Person ${n}`, email: `limit${n}@example.com`, googleId: `lim-${n}`, role: 'mentee', ...extra });
  return { user, id: String(user._id), token: signToken(user) };
};
type Person = Awaited<ReturnType<typeof person>>;

const newMentor = () => person({ role: 'mentor', inviteCode: `LIMIT${count}` });

/** Mentees written straight to the database, far faster than joining one by one */
const addMentees = (mentor: Person, n: number, mentorLinkStatus: 'pending' | 'approved') =>
  User.insertMany(
    Array.from({ length: n }, () => {
      const id = ++count;
      return { fullName: `Person ${id}`, email: `limit${id}@example.com`, googleId: `lim-${id}`, role: 'mentee', mentorId: mentor.user._id, mentorLinkStatus };
    })
  );

const inHours = (h: number) => new Date(Date.now() + h * 3600_000).toISOString();
const createTask = (who: Person, extra: Record<string, unknown> = {}) =>
  api('POST', '/tasks', { title: 'Task', type: 'personal', deadline: inHours(48), ...extra }, who.token);

before(async () => {
  mongo = await MongoMemoryServer.create();
  await connectDB(mongo.getUri('nijatask_limits_test'));
  await User.init();
  google.verify = async (credential) => profiles.get(credential) ?? null;
  server = createApp().listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(async () => {
  google.verify = realVerify;
  server?.close();
  await disconnectDB();
  await mongo?.stop();
});

afterEach(() => mock.restoreAll());

test('the limits', () => {
  assert.deepEqual(LIMITS, {
    tasksPerUser: 500,
    menteesPerGroup: 50,
    pendingPerGroup: 50,
    fileBytesPerUser: 50 * 1024 * 1024,
    uploadSignaturesPerHour: 20,
    fileLookUpsPerHour: 40,
    writesPerQuarter: 200,
    demoWritesPerQuarter: 60,
    notificationsPerUser: 200,
    videoBytes: 20 * 1024 * 1024,
    fileBytes: 10 * 1024 * 1024,
    databaseBytes: 512 * 1024 * 1024,
    pauseRatio: 0.8,
  });
});

describe('tasks per user', () => {
  const FULL = 'You can have at most 500 tasks. Delete some to add more.';
  /** Old finished tasks (archived ones count too) */
  const fill = (who: Person, n: number) =>
    Task.insertMany(
      Array.from({ length: n }, () => ({ title: 'Old', type: 'personal', status: 'done', creatorId: who.user._id, deadline: new Date(0) }))
    );

  test('the 501st task is refused; another user is not affected', async () => {
    const who = await person();
    await fill(who, 499);
    assert.equal((await createTask(who)).status, 201);
    const r = await createTask(who);
    assert.deepEqual([r.status, r.body.message], [400, FULL]);
    assert.equal(await Task.countDocuments({ creatorId: who.user._id }), 500);
    assert.equal((await createTask(await person())).status, 201);
  });

  test('a series counts each week and is refused as a whole', async () => {
    const who = await person();
    await fill(who, 498);
    const r = await createTask(who, { repeatWeeks: 3 });
    assert.deepEqual([r.status, r.body.message], [400, FULL]);
    assert.equal(await Task.countDocuments({ creatorId: who.user._id }), 498);
    assert.equal((await createTask(who, { repeatWeeks: 2 })).status, 201);
  });
});

describe('mentees per group', () => {
  test('approving a 51st mentee is refused', async () => {
    const mentor = await newMentor();
    await addMentees(mentor, 49, 'approved');
    const [first, second] = await addMentees(mentor, 2, 'pending');
    assert.equal((await api('POST', `/mentor/mentees/${first._id}/approve`, undefined, mentor.token)).status, 200);
    const r = await api('POST', `/mentor/mentees/${second._id}/approve`, undefined, mentor.token);
    assert.deepEqual([r.status, r.body.message], [400, 'A group can have at most 50 mentees.']);
    assert.equal((await User.findById(second._id))!.mentorLinkStatus, 'pending');
  });

  test('a 51st pending request is refused; approved mentees do not count', async () => {
    const mentor = await newMentor();
    await addMentees(mentor, 49, 'pending');
    await addMentees(mentor, 1, 'approved');
    const code = mentor.user.inviteCode;
    assert.equal((await api('POST', '/auth/join-mentor', { code }, (await person()).token)).status, 200);
    const late = await person();
    const r = await api('POST', '/auth/join-mentor', { code }, late.token);
    assert.deepEqual([r.status, r.body.message], [400, 'This group has too many pending requests. Try again later.']);
    assert.equal((await User.findById(late.id))!.mentorLinkStatus, 'none');
  });
});

describe('a task created while its group is being closed', () => {
  for (const type of ['group', 'private'] as const) {
    test(`a ${type} task does not survive it`, async () => {
      const mentor = await newMentor();
      const [mentee] = await addMentees(mentor, 1, 'approved');
      const realBulkWrite = TaskProgress.bulkWrite;
      mock.method(TaskProgress, 'bulkWrite', async (...args: Parameters<typeof realBulkWrite>) => {
        await closeGroup(mentor.user);
        return realBulkWrite.apply(TaskProgress, args);
      });

      const r = await createTask(mentor, { type, repeatWeeks: 2, ...(type === 'private' ? { assignedToId: String(mentee._id) } : {}) });
      assert.deepEqual([r.status, r.body.message], [400, 'You do not have a group']);
      assert.equal(await Task.countDocuments({ creatorId: mentor.user._id }), 0);
      assert.equal(await TaskProgress.countDocuments({ menteeId: mentee._id }), 0);
      assert.equal(await Notification.countDocuments({ userId: mentee._id, type: 'task_assigned' }), 0);
    });
  }
});

describe('the size of one progress row', () => {
  test('full of the longest texts it stays under 150 KB', async () => {
    const mentor = await newMentor();
    const mentee = await person({ mentorId: mentor.user._id, mentorLinkStatus: 'approved' });
    const { _id } = (await createTask(mentor, { type: 'group' })).body;
    // Three bytes each, the most a character of the allowed length can take up
    const long = (length: number) => '\u6f22'.repeat(length);
    for (let i = 0; i < HISTORY_LIMIT + 2; i += 2) {
      assert.equal((await api('POST', `/tasks/${_id}/submit`, { submissionNote: long(2000) }, mentee.token)).status, 200);
      const review = { menteeId: mentee.id, decision: 'request_changes', feedback: long(2000) };
      assert.equal((await api('POST', `/tasks/${_id}/review`, review, mentor.token)).status, 200);
    }
    for (let i = 0; i < COMMENT_LIMIT + 2; i++) {
      assert.equal((await api('POST', `/tasks/${_id}/comments`, { text: long(1000) }, mentee.token)).status, 201);
    }
    const attachment = { publicId: `nijatask/${mentee.id}/${'x'.repeat(41)}`, kind: 'raw', name: long(150), size: 1, format: 'docx', uploadedBy: mentee.user._id, at: new Date() };
    await TaskProgress.updateOne({ taskId: _id }, { $set: { attachments: Array(5).fill(attachment) } });

    const [row] = await TaskProgress.aggregate([
      { $match: { menteeId: mentee.user._id } },
      { $project: { history: { $size: '$history' }, comments: { $size: '$comments' }, bytes: { $bsonSize: '$$ROOT' } } },
    ]);
    assert.deepEqual([row.history, row.comments], [HISTORY_LIMIT, COMMENT_LIMIT]);
    assert.ok(row.bytes < 150_000, `${row.bytes} bytes`);
  });
});

describe('notifications per user', () => {
  test('only the newest 200 are kept, of each user', async () => {
    const [who, other] = [await person(), await person()];
    const old = (userId: unknown, n: number) =>
      Notification.insertMany(Array.from({ length: n }, (_, i) => ({ userId, type: 'comment', text: `old ${i}`, createdAt: new Date(Date.now() - (n - i) * 1000) })));
    await old(who.user._id, 230);
    await old(other.user._id, 30);
    // The old ones are looked for only now and then: this is such a time
    mock.method(Math, 'random', () => 0);
    await notify([who.user._id, other.user._id], 'comment', 'newest');

    const texts = (await Notification.find({ userId: who.user._id }).sort({ createdAt: -1 })).map((n) => n.text);
    assert.equal(texts.length, 200);
    assert.deepEqual([texts[0], texts[199]], ['newest', 'old 31']);
    assert.equal(await Notification.countDocuments({ userId: other.user._id }), 31);
  });
});

describe('signing in, joining and invite previews are counted apart', () => {
  const FAILED = { message: 'Too many failed attempts. Try again in 15 minutes.' };
  const call = async (base: string, method: string, path: string, body?: unknown, token?: string) => {
    const res = await fetch(base + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, body: await res.json() };
  };
  const signIn = (base: string, credential: string) => call(base, 'POST', '/auth/google', { credential });

  test('a class of 50 signing in at the same moment gets in, also after some failures', async (t) => {
    const base = startWithLimits(t);
    for (let i = 0; i < 10; i++) assert.equal((await signIn(base, 'invented')).status, 401);
    mock.method(google, 'verify', async (credential: string) => {
      await new Promise((resolve) => setTimeout(resolve, 200));
      return profiles.get(credential) ?? null;
    });
    const results = await Promise.all(Array.from({ length: 50 }, (_, i) => signIn(base, credentialFor(`class-${i}`))));
    assert.deepEqual([...new Set(results.map((r) => r.status))], [201]);
  });

  test('20 failed sign-ins from one address stop the next one', async (t) => {
    const base = startWithLimits(t);
    for (let i = 0; i < 20; i++) assert.equal((await signIn(base, 'invented')).status, 401);
    assert.deepEqual(await signIn(base, credentialFor('locked-out')), { status: 429, body: FAILED });
  });

  test('newcomers refused because sign-ups are closed do not lock out an existing user', async (t) => {
    const base = startWithLimits(t);
    const existing = credentialFor('early');
    assert.equal((await signIn(base, existing)).status, 201);
    env.signupOpen = false;
    try {
      for (let i = 0; i < 20; i++) assert.equal((await signIn(base, credentialFor(`late-${i}`))).status, 403);
      assert.equal((await signIn(base, existing)).status, 200);
    } finally {
      env.signupOpen = true;
    }
  });

  test('refusals by the limit of 60 and a server that is not ready are no failed sign-ins either', async (t) => {
    const base = startWithLimits(t);
    const verify = mock.method(google, 'verify', async () => {
      throw new HttpError(503, 'Not now');
    });
    for (let i = 0; i < 20; i++) assert.equal((await signIn(base, 'any')).status, 503);
    verify.mock.restore();
    const existing = credentialFor('regular');
    for (let i = 0; i < 40; i++) assert.ok((await signIn(base, existing)).status < 300);
    for (let i = 0; i < 21; i++) {
      assert.deepEqual(await signIn(base, existing), { status: 429, body: { message: 'Too many sign-ins from this network. Try again in 15 minutes.' } });
    }
  });

  test('wrong codes stop only their user, and only that action', async (t) => {
    const base = startWithLimits(t);
    const [who, neighbour] = [await person(), await person()];
    const preview = (p: Person) => call(base, 'GET', '/group/invite/GRP-OLD1-OLD1', undefined, p.token);
    const join = (p: Person) => call(base, 'POST', '/auth/join-mentor', { code: 'GRP-OLD1-OLD1' }, p.token);

    for (let i = 0; i < 20; i++) assert.equal((await preview(who)).status, 400);
    assert.deepEqual(await preview(who), { status: 429, body: FAILED });
    for (let i = 0; i < 20; i++) assert.equal((await join(who)).status, 400);
    assert.deepEqual(await join(who), { status: 429, body: FAILED });

    assert.equal((await preview(neighbour)).status, 400);
    assert.equal((await join(neighbour)).status, 400);
    assert.equal((await signIn(base, credentialFor('same-school'))).status, 201);
  });
});

describe('a full database', () => {
  const MB = 1024 * 1024;
  const FULL_BYTES = 0.8 * 512 * MB;
  let clock = 0;
  /** Moves the clock past the 10 minutes a result is kept */
  const expire = () => {
    mock.timers.reset();
    clock = Math.max(clock, Date.now()) + 10 * 60_000;
    mock.timers.enable({ apis: ['Date'], now: clock });
  };
  afterEach(() => mock.timers.reset());

  test('the size comes from the database', async () => {
    assert.ok((await database.size()) > 0);
  });

  test('full from 80% of 512 MB; a result is kept for 10 minutes and shared by calls made at once', async () => {
    let bytes = FULL_BYTES - 1;
    const size = mock.method(database, 'size', async () => bytes);
    expire();
    assert.deepEqual(await Promise.all([databaseFull(), databaseFull()]), [false, false]);
    assert.equal(size.mock.callCount(), 1);

    bytes = FULL_BYTES;
    mock.timers.tick(10 * 60_000 - 1);
    assert.equal(await databaseFull(), false);
    mock.timers.tick(1);
    assert.equal(await databaseFull(), true);
    assert.equal(size.mock.callCount(), 2);
    clock += 10 * 60_000;
  });

  test('a failed check does not block, and is logged', async () => {
    mock.method(database, 'size', async () => {
      throw new Error('no stats');
    });
    const log = mock.method(console, 'error', () => {});
    expire();
    assert.equal(await databaseFull(), false);
    assert.equal(log.mock.callCount(), 1);
  });

  test('new sign-ups pause, existing users still sign in', async () => {
    const existing = credentialFor('here-before');
    const signIn = (credential: string) => api('POST', '/auth/google', { credential });
    expire();
    assert.equal((await signIn(existing)).status, 201);

    mock.method(database, 'size', async () => FULL_BYTES);
    expire();
    const r = await signIn(credentialFor('newcomer'));
    assert.deepEqual([r.status, r.body.message], [503, 'Sign-ups are paused for now. Please try again later.']);
    assert.equal(await User.exists({ googleId: 'newcomer' }), null);
    assert.equal((await signIn(existing)).status, 200);
  });

  test('new tasks, comments and submissions pause; everything else goes on', async () => {
    expire();
    const mentor = await newMentor();
    const mentee = await person({ mentorId: mentor.user._id, mentorLinkStatus: 'approved' });
    const own = (await createTask(mentee)).body;
    const [group, reviewed] = [(await createTask(mentor, { type: 'group' })).body, (await createTask(mentor, { type: 'group' })).body];
    const submit = (id: string) => api('POST', `/tasks/${id}/submit`, { submissionNote: 'work' }, mentee.token);
    assert.equal((await submit(reviewed._id)).status, 200);

    mock.method(database, 'size', async () => FULL_BYTES);
    expire();
    const before = await Notification.countDocuments();
    for (const r of [
      await createTask(mentee),
      await createTask(mentor, { type: 'group', repeatWeeks: 2 }),
      await submit(group._id),
      await api('POST', `/tasks/${group._id}/comments`, { text: 'hello' }, mentee.token),
      await api('POST', `/tasks/${group._id}/comments`, { text: 'hello', menteeId: mentee.id }, mentor.token),
    ]) {
      assert.deepEqual([r.status, r.body.message], [503, 'Nijatask is full right now. Please try again later.']);
    }
    assert.equal(await Notification.countDocuments(), before);
    // Who may not do it still hears why
    assert.equal((await submit(own._id)).status, 403);

    for (const r of [
      await api('GET', '/tasks', undefined, mentee.token),
      await api('PATCH', `/tasks/${own._id}`, { title: 'New', status: 'done' }, mentee.token),
      await api('PATCH', `/tasks/${group._id}/status`, { status: 'in_progress' }, mentee.token),
      await api('POST', `/tasks/${reviewed._id}/review`, { menteeId: mentee.id, decision: 'approve' }, mentor.token),
      await api('DELETE', `/tasks/${own._id}`, undefined, mentee.token),
      await api('POST', '/group/leave', undefined, mentee.token),
      await api('DELETE', '/group', undefined, mentor.token),
    ]) {
      assert.equal(r.status, 200, JSON.stringify(r.body));
    }
  });
});
