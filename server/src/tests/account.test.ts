/**
 * The account: rename, sign out everywhere, delete. Storage and Google are fakes, no request leaves the machine.
 */
import './setupGoogle';
import { after, before, beforeEach, describe, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { connectDB, disconnectDB } from '../config/db';
import { LIMITS } from '../config/limits';
import { createApp } from '../app';
import { signToken } from '../middleware/auth';
import Notification from '../models/Notification';
import PushSubscription from '../models/PushSubscription';
import Task from '../models/Task';
import TaskProgress from '../models/TaskProgress';
import Upload from '../models/Upload';
import User from '../models/User';
import { google, type GoogleProfile } from '../services/google';
import { storage } from '../services/storage';

let mongo: MongoMemoryServer;
let server: Server;
let base = '';

const realVerify = google.verify;
const profiles = new Map<string, GoogleProfile>();
const credentialFor = (sub: string, email: string, name: string): string => {
  const credential = `token-${profiles.size}`;
  profiles.set(credential, { sub, email, name });
  return credential;
};

const realStorage = { ...storage };
/** The files the fake storage holds */
const files = new Set<string>();

const api = async (method: string, path: string, body?: unknown, token?: string) => {
  const res = await fetch(`${base}/api${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: res.status === 204 ? null : await res.json() };
};

let count = 0;
/** A user with a name and email no other test user has, so that they can be searched for in the database */
const person = async (label: string, extra: Record<string, unknown> = {}) => {
  const n = ++count;
  const fullName = `${label} Unique${n}x`;
  const email = `unique${n}x@example.com`;
  const user = await User.create({ fullName, email, googleId: `acc-${n}`, role: 'mentee', ...extra });
  return { user, id: String(user._id), fullName, email, sub: `acc-${n}`, token: signToken(user) };
};
type Person = Awaited<ReturnType<typeof person>>;

const inHours = (h: number) => new Date(Date.now() + h * 3600_000).toISOString();

const newGroup = async (label = 'Mentor') => {
  const mentor = await person(label);
  const r = await api('POST', '/group', undefined, mentor.token);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return { ...mentor, code: r.body.inviteCode as string };
};

const join = async (mentee: Person, mentor: Person & { code: string }) => {
  assert.equal((await api('POST', '/auth/join-mentor', { code: mentor.code }, mentee.token)).status, 200);
  assert.equal((await api('POST', `/mentor/mentees/${mentee.id}/approve`, undefined, mentor.token)).status, 200);
};

const newTask = async (owner: Person, data: Record<string, unknown>) => {
  const r = await api('POST', '/tasks', { title: 'Task', deadline: inHours(48), ...data }, owner.token);
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body._id as string;
};

const ok = async (method: string, path: string, body: unknown, who: Person) => {
  const r = await api(method, path, body, who.token);
  assert.ok(r.status < 300, `${method} ${path}: ${r.status} ${JSON.stringify(r.body)}`);
};

/** A file as it is stored on a task or a submission, present in the fake storage */
const file = (owner: Person, name: string) => {
  const publicId = `nijatask/${owner.id}/${name}`;
  files.add(publicId);
  return { publicId, kind: 'raw', name: `${name}.pdf`, size: 1, format: 'pdf', uploadedBy: owner.user._id, at: new Date() };
};

/** A file that was uploaded but never attached: only its Upload row tells whose it is */
const looseFile = async (owner: Person, name: string) => {
  const { publicId } = file(owner, name);
  await Upload.create({ publicId, userId: owner.user._id, kind: 'raw', bytes: 1, declared: 1 });
};

const subscribe = (who: Person) =>
  PushSubscription.create({ userId: who.user._id, endpoint: `https://fcm.googleapis.com/${who.id}`, keys: { p256dh: 'k', auth: 'a' } });

const remove = (who: Person) => api('DELETE', '/auth/me', { confirm: 'DELETE' }, who.token);

/** Every document that holds the user's id, name or email. A bare id in memberIds is the one allowed leftover. */
const traces = async (who: Person) => {
  const found: string[] = [];
  for (const collection of await mongoose.connection.db!.collections()) {
    for (const { memberIds: _allowed, ...doc } of await collection.find().toArray()) {
      const text = JSON.stringify(doc);
      if ([who.id, who.fullName, who.email].some((v) => text.includes(v))) found.push(`${collection.collectionName}: ${text}`);
    }
  }
  return found;
};

before(async () => {
  mongo = await MongoMemoryServer.create();
  await connectDB(mongo.getUri('nijatask_account_test'));
  await User.init();
  google.verify = async (credential) => profiles.get(credential) ?? null;
  Object.assign(storage, {
    enabled: true,
    url: () => '',
    list: async (prefix: string, kind: string) =>
      kind === 'raw' ? [...files].filter((id) => id.startsWith(prefix)).map((publicId) => ({ publicId, createdAt: new Date(), bytes: 1 })) : [],
    destroy: async (id: string) => void files.delete(id),
  });
  server = createApp().listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

beforeEach(() => files.clear());

after(async () => {
  google.verify = realVerify;
  Object.assign(storage, realStorage);
  server?.close();
  await disconnectDB();
  await mongo?.stop();
});

describe('editing the name', () => {
  test('the new name is saved; an empty or too long one is refused', async () => {
    const who = await person('Rename');
    const r = await api('PATCH', '/auth/me', { fullName: '  New Name ' }, who.token);
    assert.equal(r.status, 200);
    assert.equal(r.body.fullName, 'New Name');
    assert.equal(r.body.email, who.email);
    for (const fullName of ['', '   ', 'n'.repeat(81), undefined]) {
      assert.equal((await api('PATCH', '/auth/me', { fullName }, who.token)).status, 400, String(fullName));
    }
    assert.equal((await User.findById(who.id))!.fullName, 'New Name');
  });

  test('the email cannot be changed', async () => {
    const who = await person('Email');
    await api('PATCH', '/auth/me', { fullName: 'Same', email: 'other@example.com' }, who.token);
    assert.equal((await User.findById(who.id))!.email, who.email);
  });

  test('a later Google sign-in keeps the edited name', async () => {
    const first = await api('POST', '/auth/google', { credential: credentialFor('keep', 'keep@example.com', 'Google Name') });
    await api('PATCH', '/auth/me', { fullName: 'My Name' }, first.body.token);
    const again = await api('POST', '/auth/google', { credential: credentialFor('keep', 'moved@example.com', 'Google Name') });
    assert.equal(again.body.user.fullName, 'My Name');
    assert.equal(again.body.user.email, 'moved@example.com');
  });

  test('a long Google name is cut without splitting an emoji', async () => {
    // A family emoji is one character on screen and 11 UTF-16 units
    const family = '\u{1F468}\u200D\u{1F469}\u200D\u{1F467}\u200D\u{1F466}';
    for (const [i, emoji] of ['\u{1F600}', family].entries()) {
      const name = 'a'.repeat(79) + emoji;
      const r = await api('POST', '/auth/google', { credential: credentialFor(`emoji-${i}`, `emoji${i}@example.com`, name) });
      assert.equal(r.status, 201, JSON.stringify(r.body));
      assert.equal(r.body.user.fullName, 'a'.repeat(79));
    }
  });
});

describe('signing out everywhere', () => {
  test('every older token stops working and no device gets push messages', async () => {
    const who = await person('Everywhere');
    const other = signToken(who.user);
    await subscribe(who);
    assert.equal((await api('POST', '/auth/sign-out-all', undefined, who.token)).status, 204);
    assert.equal((await api('GET', '/auth/me', undefined, who.token)).status, 401);
    assert.equal((await api('GET', '/auth/me', undefined, other)).status, 401);
    assert.equal(await PushSubscription.countDocuments({ userId: who.user._id }), 0);
  });
});

describe('demo accounts', () => {
  test('cannot be renamed, signed out everywhere or deleted', async () => {
    const demo = await person('Demo', { isDemo: true });
    for (const [method, path, body] of [
      ['PATCH', '/auth/me', { fullName: 'Changed' }],
      ['POST', '/auth/sign-out-all', undefined],
      ['DELETE', '/auth/me', { confirm: 'DELETE' }],
    ] as const) {
      const r = await api(method, path, body, demo.token);
      assert.equal(r.status, 403, `${method} ${path}`);
      assert.equal(r.body.code, 'DEMO_READ_ONLY');
    }
    assert.equal((await User.findById(demo.id))!.fullName, demo.fullName);
    assert.equal((await api('GET', '/auth/me', undefined, demo.token)).status, 200);
  });
});

describe('deleting an account', () => {
  test('it needs the word DELETE', async () => {
    const who = await person('Unsure');
    for (const body of [undefined, {}, { confirm: 'delete' }, { confirm: 'DELETE ' }]) {
      const r = await api('DELETE', '/auth/me', body, who.token);
      assert.equal(r.status, 400, JSON.stringify(body));
      assert.equal(r.body.message, 'Type DELETE to confirm');
    }
    assert.equal((await api('GET', '/auth/me', undefined, who.token)).status, 200);
  });

  test('a mentee leaves nothing behind, and everyone else keeps their own data', async () => {
    const mentor = await newGroup();
    const leaving = await person('Leaving');
    const mate = await person('Mate');
    await join(leaving, mentor);
    await join(mate, mentor);
    const otherDevice = signToken(leaving.user);

    const group = await newTask(mentor, { type: 'group', title: 'Essay' });
    const own = await newTask(leaving, { type: 'personal', title: 'Own' });
    const assigned = await newTask(mentor, { type: 'private', assignedToId: leaving.id, title: 'For one' });
    await ok('POST', `/tasks/${group}/submit`, { submissionNote: 'My work' }, leaving);
    await ok('POST', `/tasks/${group}/comments`, { text: 'A question' }, leaving);
    await ok('POST', `/tasks/${group}/submit`, { submissionNote: 'Mate work' }, mate);
    await Task.updateOne({ _id: own }, { $set: { attachments: [file(leaving, 'own')] } });
    await TaskProgress.updateOne({ taskId: group, menteeId: leaving.user._id }, { $set: { attachments: [file(leaving, 'work')] } });
    await Task.updateOne({ _id: assigned }, { $set: { attachments: [file(mentor, 'for-one')] } });
    await Task.updateOne({ _id: group }, { $set: { attachments: [file(mentor, 'material')] } });
    await looseFile(leaving, 'never-attached');
    await looseFile(mentor, 'mentor-never-attached');
    await subscribe(leaving);
    await subscribe(mate);
    assert.ok(await Notification.exists({ userId: mentor.user._id, actorId: leaving.user._id }));

    assert.equal((await remove(leaving)).status, 204);

    assert.equal(await User.exists({ _id: leaving.id }), null);
    assert.equal((await api('GET', '/auth/me', undefined, otherDevice)).status, 401);
    assert.equal(await Task.exists({ _id: { $in: [own, assigned] } }), null);
    assert.deepEqual(await traces(leaving), []);
    assert.deepEqual(
      [...files].map((id) => id.split('/')[2]).sort(),
      ['material', 'mentor-never-attached'],
      'their files and the files of the removed private task are deleted'
    );
    assert.ok(await TaskProgress.exists({ taskId: group, menteeId: mate.user._id, submissionNote: 'Mate work' }));
    assert.equal(await PushSubscription.countDocuments({ userId: mate.user._id }), 1);
    assert.ok(await Notification.exists({ userId: mentor.user._id, actorId: mate.user._id }));
  });

  test('a mentor: the group is closed first, mentees keep their accounts and personal tasks', async () => {
    const mentor = await newGroup('Boss');
    const mentee = await person('Stays');
    const waiting = await person('Waiting');
    await join(mentee, mentor);
    await ok('POST', '/auth/join-mentor', { code: mentor.code }, waiting);

    const group = await newTask(mentor, { type: 'group', title: 'Group' });
    const priv = await newTask(mentor, { type: 'private', assignedToId: mentee.id, title: 'Private' });
    const own = await newTask(mentee, { type: 'personal', title: 'Mine' });
    await newTask(mentor, { type: 'personal', title: 'Plan' });
    await ok('POST', `/tasks/${group}/submit`, { submissionNote: 'work' }, mentee);
    await ok('POST', `/tasks/${group}/comments`, { text: 'Mentor words', menteeId: mentee.id }, mentor);
    await ok('POST', `/tasks/${group}/review`, { menteeId: mentee.id, decision: 'approve' }, mentor);

    assert.equal((await remove(mentor)).status, 204);

    assert.deepEqual(await traces(mentor), []);
    assert.equal(await Task.exists({ _id: { $in: [group, priv] } }), null);
    assert.ok(await Task.exists({ _id: own }));
    for (const who of [mentee, waiting]) {
      const me = await api('GET', '/auth/me', undefined, who.token);
      assert.equal(me.body.mentorId, null);
      assert.equal(me.body.mentorLinkStatus, 'none');
      // They still learn why the group is gone, from a notice that does not name the deleted account
      const told = await Notification.find({ userId: who.user._id, type: 'group_closed' });
      assert.deepEqual(
        told.map((n) => [n.text, n.actorId]),
        [['Your mentor closed the group. Your personal tasks are still here', null]]
      );
    }
  });

  test('a former mentor who already left their mentees behind is removed from their history', async () => {
    const old = await newGroup('Former');
    const mentee = await person('Moved');
    await join(mentee, old);
    const task = await newTask(old, { type: 'group' });
    await ok('POST', `/tasks/${task}/comments`, { text: 'Old words', menteeId: mentee.id }, old);
    const next = await newGroup();
    await ok('POST', '/auth/join-mentor', { code: next.code }, mentee);

    assert.equal((await remove(old)).status, 204);
    assert.deepEqual(await traces(old), []);
  });

  test("another mentor's selected-members task does not open to the whole group", async () => {
    const mentor = await newGroup();
    const chosen = await person('Chosen');
    const other = await person('Other');
    await join(chosen, mentor);
    await join(other, mentor);
    const task = await newTask(mentor, { type: 'group', memberIds: [chosen.id], title: 'Selected only' });

    assert.equal((await remove(chosen)).status, 204);

    assert.deepEqual((await Task.findById(task))!.memberIds.map(String), [chosen.id]);
    assert.deepEqual((await api('GET', '/tasks', undefined, other.token)).body, []);
    assert.deepEqual((await api('GET', '/tasks', undefined, mentor.token)).body[0].assignees, []);
  });

  test('a storage error does not block it', async () => {
    const who = await person('Storage');
    const task = await newTask(who, { type: 'personal' });
    await Task.updateOne({ _id: task }, { $set: { attachments: [file(who, 'stuck')] } });
    await looseFile(who, 'loose');
    const { destroy } = storage;
    storage.destroy = async () => Promise.reject(new Error('storage down'));
    const log = mock.method(console, 'error', () => {});
    try {
      assert.equal((await remove(who)).status, 204);
    } finally {
      storage.destroy = destroy;
      log.mock.restore();
    }
    assert.deepEqual(await traces(who), []);
  });

  test('after an interruption the user can sign in and delete again', async () => {
    const mentor = await newGroup('Broken');
    const task = await newTask(mentor, { type: 'personal' });
    const fail = mock.method(Task, 'deleteMany', (async () => {
      throw new Error('connection lost');
    }) as never);
    const log = mock.method(console, 'error', () => {});
    try {
      assert.equal((await remove(mentor)).status, 500);
    } finally {
      fail.mock.restore();
      log.mock.restore();
    }
    assert.equal((await api('GET', '/auth/me', undefined, mentor.token)).status, 401);
    const back = await api('POST', '/auth/google', { credential: credentialFor(mentor.sub, mentor.email, 'Ignored') });
    assert.equal(back.status, 200);
    assert.equal((await api('DELETE', '/auth/me', { confirm: 'DELETE' }, back.body.token)).status, 204);
    assert.equal(await Task.exists({ _id: task }), null);
    assert.deepEqual(await traces(mentor), []);
  });

  test('what another device writes while the files are being deleted is removed too', async () => {
    const who = await person('Late');
    await looseFile(who, 'loose');
    const destroy = storage.destroy;
    storage.destroy = async (id, kind) => {
      await Task.create({ title: 'Late', type: 'personal', creatorId: who.user._id, deadline: new Date(inHours(1)) });
      await destroy(id, kind);
    };
    try {
      assert.equal((await remove(who)).status, 204);
    } finally {
      storage.destroy = destroy;
    }
    assert.deepEqual(await traces(who), []);
  });

  test('signing in again with the same Google account makes a new, empty account', async () => {
    const first = await api('POST', '/auth/google', { credential: credentialFor('again', 'again@example.com', 'Again') });
    await ok('POST', '/tasks', { title: 'Old', type: 'personal', deadline: inHours(5) }, { token: first.body.token } as Person);
    assert.equal((await api('DELETE', '/auth/me', { confirm: 'DELETE' }, first.body.token)).status, 204);

    const second = await api('POST', '/auth/google', { credential: credentialFor('again', 'again@example.com', 'Again') });
    assert.equal(second.status, 201);
    assert.notEqual(second.body.user.id, first.body.user.id);
    assert.deepEqual((await api('GET', '/tasks', undefined, second.body.token)).body, []);
  });

  test('it does not give new file look-ups to someone who signs up again with the same Google account', async () => {
    const inspect = mock.method(storage, 'inspect', async () => null);
    const list = mock.method(storage, 'list');
    const signUp = async (sub: string) => (await api('POST', '/auth/google', { credential: credentialFor(sub, `${sub}@example.com`, 'Again') })).body;
    const attach = (who: { token: string; user: { id: string } }, n: number) => {
      const attachments = [{ publicId: `nijatask/${who.user.id}/invented-${n}.pdf`, kind: 'raw', name: 'a.pdf' }];
      return api('POST', '/tasks', { title: 'Task', type: 'personal', deadline: inHours(48), attachments }, who.token);
    };
    try {
      const first = await signUp('look-ups');
      for (let i = 0; i < LIMITS.fileLookUpsPerHour; i++) assert.equal((await attach(first, i)).status, 400);
      assert.equal((await api('DELETE', '/auth/me', { confirm: 'DELETE' }, first.token)).status, 204);

      const second = await signUp('look-ups');
      assert.notEqual(second.user.id, first.user.id);
      assert.equal((await attach(second, 0)).status, 429);
      assert.equal((await attach(await signUp('somebody-else'), 0)).status, 400);
      assert.equal(inspect.mock.callCount(), LIMITS.fileLookUpsPerHour + 1);
      assert.equal(list.mock.callCount(), 0);
    } finally {
      inspect.mock.restore();
      list.mock.restore();
    }
  });
});
