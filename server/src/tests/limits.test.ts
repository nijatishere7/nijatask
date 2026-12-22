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
import { LIMITS } from '../config/limits';
import { createApp } from '../app';
import { signToken } from '../middleware/auth';
import Notification from '../models/Notification';
import Task from '../models/Task';
import TaskProgress from '../models/TaskProgress';
import User from '../models/User';
import { database, databaseFull } from '../services/capacity';
import { google, type GoogleProfile } from '../services/google';
import { closeGroup } from '../services/groups';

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

describe('a full database', () => {
  const MB = 1024 * 1024;
  const FULL_BYTES = 0.8 * 512 * MB;
  let clock = Date.now();
  /** Moves the clock past the 10 minutes a result is kept */
  const expire = () => {
    mock.timers.reset();
    clock += 10 * 60_000;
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
});
