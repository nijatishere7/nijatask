/**
 * Demo mode (DEMO_MODE=1): one-click demo accounts, read-only guards, daily reset.
 * Runs in its own process against a temporary in-memory MongoDB. Run with: npm test
 */
import './setupDemo';
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { connectDB, disconnectDB } from '../config/db';
import { createApp } from '../app';
import { storage } from '../services/storage';
import { resetDemo, DEMO_EMAILS } from '../services/demo';
import User from '../models/User';
import { signToken } from '../middleware/auth';
import Task from '../models/Task';
import TaskProgress from '../models/TaskProgress';
import Notification from '../models/Notification';
import PushSubscription from '../models/PushSubscription';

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
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null, headers: res.headers };
};

const demoLogin = async (role: 'mentor' | 'mentee') => {
  const r = await api('POST', '/auth/demo', { role });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body as { token: string; user: any }; // eslint-disable-line @typescript-eslint/no-explicit-any
};

const inHours = (h: number) => new Date(Date.now() + h * 3600_000).toISOString();
const SEEDED_TASKS = 9;

before(async () => {
  mongo = await MongoMemoryServer.create();
  await connectDB(mongo.getUri('nijatask_demo_test'));
  await User.init();
  server = createApp().listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(async () => {
  server?.close();
  await disconnectDB();
  await mongo?.stop();
});

describe('demo mode', () => {
  test('GET /auth/options reports that the demo is enabled', async () => {
    const r = await api('GET', '/auth/options');
    assert.equal(r.status, 200);
    assert.equal(r.body.demo, true);
    assert.equal((await api('GET', '/auth/demo')).status, 404);
  });

  test('before the database is seeded, demo login answers 503', async () => {
    const r = await api('POST', '/auth/demo', { role: 'mentor' });
    assert.equal(r.status, 503);
    assert.equal(r.body.message, 'The demo is being reset. Try again in a minute.');
  });

  test('storage is disabled in tests, so reset must not need Cloudinary', async () => {
    assert.equal(storage.enabled, false);
    await resetDemo();
    assert.equal(await Task.countDocuments(), SEEDED_TASKS);
  });

  test('demo login as mentor and mentee', async () => {
    const m = await demoLogin('mentor');
    assert.equal(m.user.isDemo, true);
    assert.equal(m.user.role, 'mentor');
    assert.equal(m.user.email, DEMO_EMAILS.mentor);
    assert.equal(m.user.email, 'demo.mentor@example.com');
    assert.match(m.user.inviteCode, /^GRP-/);

    const e = await demoLogin('mentee');
    assert.equal(e.user.isDemo, true);
    assert.equal(e.user.role, 'mentee');
    assert.equal(e.user.email, 'demo.mentee@example.com');
    assert.equal(e.user.mentorLinkStatus, 'approved');
    assert.equal(e.user.mustChangePassword, false);
  });

  test('an invalid role is rejected with 400', async () => {
    assert.equal((await api('POST', '/auth/demo', { role: 'admin' })).status, 400);
    assert.equal((await api('POST', '/auth/demo', {})).status, 400);
  });

  test('a demo email cannot be used with a password (hash is random)', async () => {
    const r = await api('POST', '/auth/login', { email: 'demo.mentor@example.com', password: 'Password123!' });
    assert.equal(r.status, 401);
  });

  test('all seeded demo users are flagged, registered users are not', async () => {
    assert.equal(await User.countDocuments({ isDemo: true }), 5);
    assert.equal(await User.countDocuments({ isDemo: { $ne: true } }), 0);
  });

  test('mentor: sensitive actions are blocked with DEMO_READ_ONLY', async () => {
    const m = await demoLogin('mentor');
    const mentees = await api('GET', '/mentor/mentees', undefined, m.token);
    const menteeId = mentees.body.approved[0].id;
    const blocked = [
      await api('POST', '/mentor/invite-code/rotate', undefined, m.token),
      await api('POST', `/mentor/mentees/${menteeId}/reset-code`, undefined, m.token),
      await api('DELETE', `/mentor/mentees/${menteeId}`, undefined, m.token),
      await api('POST', '/auth/change-password', { currentPassword: 'x', newPassword: 'NewPassword123!' }, m.token),
    ];
    for (const r of blocked) {
      assert.equal(r.status, 403);
      assert.equal(r.body.code, 'DEMO_READ_ONLY');
      assert.equal(r.body.message, 'This action is disabled in the demo');
    }
    // nothing changed: the mentee is still approved and the token still works
    assert.equal((await api('GET', '/mentor/mentees', undefined, m.token)).body.approved.length, 3);
    assert.equal((await api('GET', '/auth/me', undefined, m.token)).status, 200);
  });

  test('mentee: change-password and join-mentor are blocked', async () => {
    const e = await demoLogin('mentee');
    const a = await api('POST', '/auth/change-password', { currentPassword: 'x', newPassword: 'NewPassword123!' }, e.token);
    assert.equal(a.status, 403);
    assert.equal(a.body.code, 'DEMO_READ_ONLY');
    const m = await demoLogin('mentor');
    const b = await api('POST', '/auth/join-mentor', { code: m.user.inviteCode }, e.token);
    assert.equal(b.status, 403);
    assert.equal(b.body.code, 'DEMO_READ_ONLY');
    assert.equal((await api('GET', '/auth/me', undefined, e.token)).body.mentorLinkStatus, 'approved');
  });

  test('a real person cannot register into the demo group', async () => {
    const m = await demoLogin('mentor');
    const r = await api('POST', '/auth/register', {
      fullName: 'Real Person',
      email: 'real.person@example.com',
      password: 'Password123!',
      role: 'mentee',
      code: m.user.inviteCode,
    });
    assert.equal(r.status, 400, JSON.stringify(r.body));
    assert.equal(r.body.message, "This is the demo group and can't be joined.");
    assert.equal(await User.countDocuments({ email: 'real.person@example.com' }), 0);
  });

  test('a real mentee cannot switch to the demo group', async () => {
    const m = await demoLogin('mentor');
    const user = await User.create({ fullName: 'Real Mentee', email: 'real.mentee@example.com', passwordHash: 'unused', role: 'mentee' });
    const r = await api('POST', '/auth/join-mentor', { code: m.user.inviteCode }, signToken(user));
    assert.equal(r.status, 400, JSON.stringify(r.body));
    assert.equal(r.body.message, "This is the demo group and can't be joined.");
    const after = await User.findById(user._id);
    assert.equal(after!.mentorLinkStatus, 'none');
    assert.equal(after!.mentorId, null);
    await user.deleteOne();
  });

  test('push subscriptions are blocked on demo accounts (guard runs before the push-disabled check)', async () => {
    const sub = { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys: { p256dh: 'p', auth: 'a' } };
    for (const role of ['mentor', 'mentee'] as const) {
      const u = await demoLogin(role);
      const r = await api('POST', '/push/subscriptions', sub, u.token);
      assert.equal(r.status, 403);
      assert.equal(r.body.code, 'DEMO_READ_ONLY');
    }
  });

  test('mentor lists 3 approved and 1 pending mentee', async () => {
    const m = await demoLogin('mentor');
    const r = await api('GET', '/mentor/mentees', undefined, m.token);
    assert.equal(r.body.approved.length, 3);
    assert.equal(r.body.pending.length, 1);
    assert.equal(r.body.pending[0].fullName, 'Maria Costa');
  });

  test('the seed looks like real app data', async () => {
    const e = await demoLogin('mentee');
    const sam = await api('GET', '/tasks', undefined, e.token);
    const titles = sam.body.map((t: { title: string }) => t.title);
    assert.ok(titles.includes('Build a personal portfolio page'), titles.join('|'));
    assert.ok(titles.includes('Weekly reflection (1/3)'));
    assert.ok(titles.includes('Mock interview prep'));
    assert.ok(titles.includes('Finish SQL course'));
    assert.ok(!titles.includes('Fix accessibility issues'), 'private task of another mentee must stay hidden');
    const unread = await Notification.countDocuments({ readAt: null });
    assert.ok(unread >= 4);
    assert.equal(await TaskProgress.countDocuments({ status: 'done' }), 3);
    assert.equal(await TaskProgress.countDocuments({ status: 'submitted' }), 2);
    assert.equal(await TaskProgress.countDocuments({ status: 'changes_requested' }), 1);
    assert.equal(await TaskProgress.countDocuments({ shareWithGroup: true }), 2);
    const onboarding = await Task.findOne({ title: 'Read the onboarding guide' });
    const shared = await api('GET', `/tasks/${onboarding!._id}/shared`, undefined, e.token);
    assert.equal(shared.status, 200, JSON.stringify(shared.body));
    assert.ok(shared.body.length >= 1, 'Sam should see a shared example');
    assert.equal(shared.body[0].author.fullName, 'Priya Shah');
  });

  test('mentor can still create tasks and approve the pending mentee', async () => {
    const m = await demoLogin('mentor');
    const t = await api('POST', '/tasks', { title: 'Visitor task', type: 'group', deadline: inHours(48) }, m.token);
    assert.equal(t.status, 201, JSON.stringify(t.body));
    const pending = (await api('GET', '/mentor/mentees', undefined, m.token)).body.pending[0];
    const a = await api('POST', `/mentor/mentees/${pending.id}/approve`, undefined, m.token);
    assert.ok(a.status >= 200 && a.status < 300, JSON.stringify(a.body));
  });

  test('POST /internal/reset-demo: 404 without the secret, wipes visitor data and re-seeds with it', async () => {
    const call = (auth?: string) =>
      fetch(`${base}/api/internal/reset-demo`, { method: 'POST', headers: auth ? { Authorization: auth } : {} });
    assert.equal((await call()).status, 404);
    assert.equal((await call('Bearer wrong-secret')).status, 404);
    assert.ok((await Task.countDocuments()) > SEEDED_TASKS); // the visitor task from the previous test

    const ok = await call(`Bearer ${process.env.CRON_SECRET}`);
    assert.equal(ok.status, 200);
    assert.deepEqual(await ok.json(), { ok: true });
    assert.equal(await Task.countDocuments(), SEEDED_TASKS);
    assert.equal(await Task.countDocuments({ title: 'Visitor task' }), 0);
    // Maria is pending again
    const m = await demoLogin('mentor');
    assert.equal((await api('GET', '/mentor/mentees', undefined, m.token)).body.pending.length, 1);
  });
});

describe('demo reset scope', () => {
  const demoUserIds = () => User.find({ isDemo: true }).distinct('_id');

  const assertFreshSeed = async () => {
    const ids = await demoUserIds();
    assert.equal(ids.length, 5);
    assert.equal(await Task.countDocuments({ creatorId: { $in: ids } }), SEEDED_TASKS);
    assert.equal(await TaskProgress.countDocuments({ menteeId: { $in: ids } }), 17);
    assert.equal(await Notification.countDocuments({ userId: { $in: ids } }), 5);
  };

  const realUser = (email: string, role: 'mentor' | 'mentee', extra: Record<string, unknown> = {}) =>
    User.create({ fullName: 'Real Person', email, passwordHash: 'unused', role, ...extra });

  const attachment = (publicId: string, uploadedBy: unknown) => ({
    publicId,
    kind: 'image' as const,
    name: 'photo.png',
    size: 10,
    format: 'png',
    uploadedBy: uploadedBy as mongoose.Types.ObjectId,
    at: new Date(),
  });

  const clearRealData = async () => {
    const ids = await demoUserIds();
    await Task.deleteMany({ creatorId: { $nin: ids } });
    await TaskProgress.deleteMany({ menteeId: { $nin: ids } });
    await Notification.deleteMany({ userId: { $nin: ids } });
    await PushSubscription.deleteMany({});
    await User.deleteMany({ isDemo: { $ne: true } });
  };

  const snapshot = async () => {
    const ids = await demoUserIds();
    const real = await User.find({ isDemo: { $ne: true } }).sort({ _id: 1 }).lean();
    return {
      users: real,
      tasks: await Task.find({ creatorId: { $nin: ids } }).sort({ _id: 1 }).lean(),
      progress: await TaskProgress.find({ menteeId: { $in: real.map((u) => u._id) } }).sort({ _id: 1 }).lean(),
      notifications: await Notification.find({ userId: { $in: real.map((u) => u._id) } }).sort({ _id: 1 }).lean(),
      push: await PushSubscription.find().sort({ _id: 1 }).lean(),
    };
  };

  test("a reset leaves a real user's data identical", async () => {
    await resetDemo();
    const mentor = await realUser('real.mentor@example.com', 'mentor', { inviteCode: 'GRP-REAL-0001' });
    const mentee = await realUser('real.approved@example.com', 'mentee', { mentorId: mentor._id, mentorLinkStatus: 'approved' });
    const deadline = new Date(Date.now() + 48 * 3600_000);
    const groupTask = await Task.create({ type: 'group', title: 'Real group task', creatorId: mentor._id, mentorId: mentor._id, deadline });
    await Task.create({ type: 'personal', title: 'Real personal task', creatorId: mentee._id, deadline });
    // A real mentor's task is picked by its owner only, never by who it is assigned to
    const sam = await User.findOne({ email: DEMO_EMAILS.mentee });
    await Task.create({ type: 'private', title: 'Assigned to a demo user', creatorId: mentor._id, mentorId: mentor._id, assignedToId: sam!._id, deadline });
    await TaskProgress.create({ taskId: groupTask._id, menteeId: mentee._id, comments: [{ by: mentor._id, text: 'Nice', at: new Date() }] });
    await Notification.create({ userId: mentee._id, type: 'comment', text: 'Real comment', taskId: groupTask._id });
    await Notification.create({ userId: mentor._id, type: 'join_request', text: 'Real request' });
    await PushSubscription.create({ userId: mentee._id, endpoint: 'https://fcm.googleapis.com/fcm/send/real', keys: { p256dh: 'p', auth: 'a' } });

    const before = await snapshot();
    assert.equal(before.tasks.length, 3);
    await resetDemo();
    assert.deepEqual(await snapshot(), before);
    await assertFreshSeed();
    await clearRealData();
  });

  test('a real user linked to the demo mentor becomes solo', async () => {
    const mentor = await User.findOne({ email: DEMO_EMAILS.mentor });
    const user = await realUser('real.linked@example.com', 'mentee', { mentorId: mentor!._id, mentorLinkStatus: 'approved' });
    await resetDemo();
    const after = await User.findById(user._id);
    assert.ok(after, 'the account must survive');
    assert.equal(after.mentorId, null);
    assert.equal(after.mentorLinkStatus, 'none');
    await clearRealData();
  });

  test('visitor changes are gone and the seed is back', async () => {
    const m = await demoLogin('mentor');
    const e = await demoLogin('mentee');
    await api('POST', '/tasks', { title: 'Visitor group task', type: 'group', deadline: inHours(48) }, m.token);
    await api('POST', '/tasks', { title: 'Visitor personal task', type: 'personal', deadline: inHours(48) }, e.token);
    await PushSubscription.create({ userId: m.user.id, endpoint: 'https://fcm.googleapis.com/fcm/send/demo', keys: { p256dh: 'p', auth: 'a' } });
    await resetDemo();
    await assertFreshSeed();
    assert.equal(await Task.countDocuments(), SEEDED_TASKS);
    assert.equal(await PushSubscription.countDocuments(), 0);
    assert.equal(await User.countDocuments(), 5);
  });

  test('two resets at once end with one seed', async () => {
    await Promise.all([resetDemo(), resetDemo()]);
    await assertFreshSeed();
    assert.equal(await Task.countDocuments(), SEEDED_TASKS);
  });

  test('an interrupted reset can run again', async () => {
    await Task.deleteMany({ creatorId: { $in: await demoUserIds() } });
    await User.deleteMany({ email: { $in: ['demo.priya@example.com', DEMO_EMAILS.mentor] } });
    await resetDemo();
    await assertFreshSeed();
  });

  test('a reset that fails half-way through seeding can run again', async (t) => {
    const failing = t.mock.method(Notification, 'insertMany', async () => {
      throw new Error('connection lost');
    });
    await assert.rejects(resetDemo(), /connection lost/);
    failing.mock.restore();
    await resetDemo();
    await assertFreshSeed();
    assert.equal(await Task.countDocuments(), SEEDED_TASKS);
  });

  test('demo files are released, shared ones are kept, and a storage error does not stop the seed', async (t) => {
    const ids = await demoUserIds();
    const task = await Task.findOne({ creatorId: { $in: ids }, title: 'Mock interview prep' });
    const real = await realUser('real.files@example.com', 'mentee');
    await Task.updateOne({ _id: task!._id }, { $set: { attachments: [attachment('nijatask/x/demo-only', ids[0]), attachment('nijatask/x/shared', ids[0])] } });
    await Task.create({ type: 'personal', title: 'Keeps the shared file', creatorId: real._id, deadline: new Date(), attachments: [attachment('nijatask/x/shared', real._id)] });

    const destroyed: string[] = [];
    storage.enabled = true;
    t.after(() => {
      storage.enabled = false;
    });
    t.mock.method(console, 'error', () => {});
    t.mock.method(storage, 'destroy', async (publicId: string) => {
      destroyed.push(publicId);
      throw new Error('storage is down');
    });

    await resetDemo();
    assert.deepEqual(destroyed, ['nijatask/x/demo-only']);
    await assertFreshSeed();
    await clearRealData();
  });

  test('demo accounts cannot upload', async () => {
    const ref = { publicId: 'nijatask/x/new', kind: 'image', name: 'photo.png' };
    const demoReadOnly = (r: Res) => {
      assert.equal(r.status, 403, JSON.stringify(r.body));
      assert.equal(r.body.code, 'DEMO_READ_ONLY');
    };
    const m = await demoLogin('mentor');
    const e = await demoLogin('mentee');
    const portfolio = await Task.findOne({ title: 'Build a personal portfolio page' });
    for (const u of [m, e]) {
      demoReadOnly(await api('POST', '/uploads/sign', { name: 'photo.png', size: 10 }, u.token));
      demoReadOnly(await api('POST', '/tasks', { title: 'With file', type: 'personal', deadline: inHours(48), attachments: [ref] }, u.token));
    }
    demoReadOnly(await api('PATCH', `/tasks/${portfolio!._id}`, { attachments: [ref] }, m.token));
    demoReadOnly(await api('POST', `/tasks/${portfolio!._id}/submit`, { submissionNote: 'Done', attachments: [ref] }, e.token));

    // A file that is already attached can stay
    await Task.updateOne({ _id: portfolio!._id }, { $set: { attachments: [attachment(ref.publicId, m.user.id)] } });
    const kept = await api('PATCH', `/tasks/${portfolio!._id}`, { attachments: [ref] }, m.token);
    assert.equal(kept.status, 200, JSON.stringify(kept.body));
    assert.equal(kept.body.attachments.length, 1);
  });

  test('POST /internal/reset-demo works on a database with any name', async () => {
    await disconnectDB();
    await connectDB(mongo.getUri('other'));
    const res = await fetch(`${base}/api/internal/reset-demo`, { method: 'POST', headers: { Authorization: `Bearer ${process.env.CRON_SECRET}` } });
    assert.equal(res.status, 200);
    await assertFreshSeed();
  });
});
