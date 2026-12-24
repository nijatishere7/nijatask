/**
 * Groups: create, close, leave and preview. Users are made directly, without a sign-in route.
 */
import './setup';
import { after, before, describe, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { connectDB, disconnectDB } from '../config/db';
import { createApp } from '../app';
import { signToken } from '../middleware/auth';
import Notification from '../models/Notification';
import Task from '../models/Task';
import TaskProgress from '../models/TaskProgress';
import User, { type UserDoc } from '../models/User';
import { closeGroup } from '../services/groups';
import { runDeadlineReminders } from '../services/reminders';
import { storage } from '../services/storage';

let mongo: MongoMemoryServer;
let server: Server;
let base = '';

const api = async (method: string, path: string, body?: unknown, token?: string) => {
  const res = await fetch(`${base}/api${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
};

let count = 0;
const person = async (fullName: string, extra: Record<string, unknown> = {}) => {
  const n = ++count;
  const user = await User.create({ fullName, email: `user${n}@example.com`, googleId: `g-${n}`, role: 'mentee', ...extra });
  return { user, id: String(user._id), token: signToken(user) };
};
type Person = Awaited<ReturnType<typeof person>>;

const inHours = (h: number) => new Date(Date.now() + h * 3600_000).toISOString();

const newGroup = async (name = 'Mentor') => {
  const mentor = await person(name);
  const r = await api('POST', '/group', undefined, mentor.token);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return { ...mentor, code: r.body.inviteCode as string };
};

const join = async (mentee: Person, code: string) => {
  const r = await api('POST', '/auth/join-mentor', { code }, mentee.token);
  assert.equal(r.status, 200, JSON.stringify(r.body));
};

const approve = async (mentor: Person, mentee: Person) =>
  assert.equal((await api('POST', `/mentor/mentees/${mentee.id}/approve`, undefined, mentor.token)).status, 200);

const newTask = async (owner: Person, data: Record<string, unknown>) => {
  const r = await api('POST', '/tasks', { title: 'Task', deadline: inHours(48), ...data }, owner.token);
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body._id as string;
};

const titles = async (who: Person) => {
  const r = await api('GET', '/tasks', undefined, who.token);
  return (r.body as { title: string }[]).map((t) => t.title).sort();
};

const link = async (who: Person) => {
  const u = (await User.findById(who.id))!;
  return { mentorId: u.mentorId ? String(u.mentorId) : null, status: u.mentorLinkStatus };
};
const SOLO = { mentorId: null, status: 'none' };

/** A group with an approved and a pending mentee, one task of every type and a personal task for everyone */
const fullGroup = async () => {
  const mentor = await newGroup('Mara Mentor');
  const approved = await person('Ann Approved');
  const pending = await person('Pete Pending');
  await join(approved, mentor.code);
  await approve(mentor, approved);
  await join(pending, mentor.code);
  const taskIds = [
    await newTask(mentor, { title: 'For all', type: 'group' }),
    await newTask(mentor, { title: 'For Ann', type: 'private', assignedToId: approved.id }),
  ];
  const personal = [
    await newTask(mentor, { title: 'Mentor own', type: 'personal' }),
    await newTask(approved, { title: 'Ann own', type: 'personal' }),
    await newTask(pending, { title: 'Pete own', type: 'personal' }),
  ];
  await Notification.create({ userId: approved.user._id, type: 'deadline_soon', text: 'own reminder', taskId: personal[1] });
  return { mentor, approved, pending, taskIds, personal };
};

const assertClosed = async ({ mentor, approved, pending, taskIds, personal }: Awaited<ReturnType<typeof fullGroup>>) => {
  const owner = (await User.findById(mentor.id))!;
  assert.equal(owner.role, 'mentee');
  assert.equal(owner.inviteCode, undefined);
  assert.deepEqual(await link(mentor), SOLO);
  assert.deepEqual(await link(approved), SOLO);
  assert.deepEqual(await link(pending), SOLO);
  assert.equal(await Task.countDocuments({ _id: { $in: taskIds } }), 0);
  assert.equal(await TaskProgress.countDocuments({ taskId: { $in: taskIds } }), 0);
  assert.equal(await Notification.countDocuments({ taskId: { $in: taskIds } }), 0);
  assert.equal(await Task.countDocuments({ _id: { $in: personal } }), 3);
  assert.equal(await Notification.countDocuments({ taskId: personal[1] }), 1);
};

before(async () => {
  mongo = await MongoMemoryServer.create();
  await connectDB(mongo.getUri('nijatask_group_test'));
  await User.init();
  server = createApp().listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(async () => {
  server?.close();
  await disconnectDB();
  await mongo?.stop();
});

describe('creating a group', () => {
  test('a solo user becomes a mentor with a group code and keeps personal tasks', async () => {
    const solo = await person('Solo');
    await newTask(solo, { title: 'Mine', type: 'personal' });
    const r = await api('POST', '/group', undefined, solo.token);
    assert.equal(r.status, 200);
    assert.equal(r.body.role, 'mentor');
    assert.match(r.body.inviteCode, /^GRP-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    assert.deepEqual(await titles(solo), ['Mine']);

    const again = await api('POST', '/group', undefined, solo.token);
    assert.equal(again.status, 400);
    assert.equal(again.body.message, 'You already have a group');
  });

  test('two requests at once make one group with one code', async () => {
    const solo = await person('Twice');
    const results = await Promise.all([api('POST', '/group', undefined, solo.token), api('POST', '/group', undefined, solo.token)]);
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 400]);
    assert.equal(results.find((r) => r.status === 200)!.body.inviteCode, (await User.findById(solo.id))!.inviteCode);
  });

  test('a pending or approved mentee cannot create one', async () => {
    const mentor = await newGroup();
    const mentee = await person('Member');
    await join(mentee, mentor.code);
    for (const status of ['pending', 'approved']) {
      if (status === 'approved') await approve(mentor, mentee);
      const r = await api('POST', '/group', undefined, mentee.token);
      assert.equal(r.status, 400, status);
      assert.equal(r.body.message, 'Leave your group before you create one');
      assert.equal((await User.findById(mentee.id))!.role, 'mentee');
    }
  });
});

describe('leaving a group', () => {
  test('an approved mentee becomes solo, the mentor is told, personal tasks stay', async () => {
    const mentor = await newGroup();
    const mentee = await person('Leaver');
    await join(mentee, mentor.code);
    await approve(mentor, mentee);
    await newTask(mentee, { title: 'Mine', type: 'personal' });
    await newTask(mentor, { title: 'Ours', type: 'group' });

    const r = await api('POST', '/group/leave', undefined, mentee.token);
    assert.equal(r.status, 200);
    assert.equal(r.body.mentorLinkStatus, 'none');
    assert.equal(r.body.mentorId, null);
    assert.deepEqual(await titles(mentee), ['Mine']);
    const told = await Notification.find({ userId: mentor.user._id, type: 'mentee_left' });
    assert.deepEqual(told.map((n) => n.text), ['Leaver left your group']);
  });

  test('nothing of the group is left in the list or the archive, so a solo user needs no filter for it', async () => {
    const mentor = await newGroup();
    const mentee = await person('Finisher');
    await join(mentee, mentor.code);
    await approve(mentor, mentee);
    const taskId = await newTask(mentor, { title: 'Long ago', type: 'group' });
    await Task.updateOne({ _id: taskId }, { $set: { deadline: new Date(Date.now() - 30 * 24 * 3600_000) } });
    await TaskProgress.updateOne({ taskId, menteeId: mentee.user._id }, { $set: { status: 'done' } });
    const archive = async () => (await api('GET', '/tasks?archive=1', undefined, mentee.token)).body.map((t: { title: string }) => t.title);
    assert.deepEqual(await archive(), ['Long ago']);

    await api('POST', '/group/leave', undefined, mentee.token);
    assert.deepEqual(await archive(), []);
    assert.deepEqual(await titles(mentee), []);
  });

  test('leaving while pending cancels the request quietly', async () => {
    const mentor = await newGroup();
    const mentee = await person('Shy');
    await join(mentee, mentor.code);
    assert.equal((await api('POST', '/group/leave', undefined, mentee.token)).status, 200);
    assert.deepEqual(await link(mentee), SOLO);
    assert.equal(await Notification.countDocuments({ userId: mentor.user._id, type: 'mentee_left' }), 0);
  });

  test('without a group there is nothing to leave', async () => {
    const solo = await person('Nobody');
    const mentor = await newGroup();
    for (const who of [solo, mentor]) {
      const r = await api('POST', '/group/leave', undefined, who.token);
      assert.equal(r.status, 400);
      assert.equal(r.body.message, 'You are not in a group');
    }
  });
});

describe('notices after a mentee has left', () => {
  const notices = (who: Person, taskIds: string[]) => Notification.countDocuments({ userId: who.user._id, taskId: { $in: taskIds } });

  /** The four ways a mentee stops being in the group; `move` is what transfer-mentees does */
  const ways: Record<string, (mentor: Person, mentee: Person) => Promise<unknown>> = {
    left: (_mentor, mentee) => api('POST', '/group/leave', undefined, mentee.token),
    'was removed': (mentor, mentee) => api('DELETE', `/mentor/mentees/${mentee.id}`, undefined, mentor.token),
    switched: async (_mentor, mentee) => join(mentee, (await newGroup('Next')).code),
    'was moved': async (_mentor, mentee) => User.updateOne({ _id: mentee.id }, { mentorId: (await newGroup('Next')).user._id }),
  };
  for (const [way, end] of Object.entries(ways)) {
    test(`a mentee who ${way} hears nothing more, and the old mentor nothing from them`, async () => {
      const { mentor, approved, taskIds } = await fullGroup();
      const stays = await person('Stan Stays');
      await join(stays, mentor.code);
      await approve(mentor, stays);
      await end(mentor, approved);
      await Notification.deleteMany({});

      for (const [i, id] of taskIds.entries()) {
        const change = { title: 'New plan', deadline: inHours(20 + i), attachments: [] };
        assert.equal((await api('PATCH', `/tasks/${id}`, change, mentor.token)).status, 200);
        await api('POST', `/tasks/${id}/comments`, { text: 'to you', menteeId: approved.id }, mentor.token);
        await api('POST', `/tasks/${id}/review`, { decision: 'request_changes', feedback: 'x', menteeId: approved.id }, mentor.token);
      }
      await runDeadlineReminders();
      assert.equal(await notices(approved, taskIds), 0);
      // The one who is still there hears of the new deadline, and is reminded
      assert.equal(await notices(stays, taskIds), 2);

      for (const id of taskIds) {
        assert.equal((await api('POST', `/tasks/${id}/submit`, { submissionNote: 'late' }, approved.token)).status, 404);
        assert.equal((await api('POST', `/tasks/${id}/comments`, { text: 'hello' }, approved.token)).status, 404);
        assert.equal((await api('PATCH', `/tasks/${id}/status`, { status: 'in_progress' }, approved.token)).status, 404);
        assert.equal((await api('PATCH', `/tasks/${id}/share`, { share: true }, approved.token)).status, 404);
      }
      assert.equal(await notices(mentor, taskIds), 0);
    });
  }
});

describe('closing a group', () => {
  test('mentees become solo and are told, group and private tasks go, personal tasks stay, the code stops working', async () => {
    const g = await fullGroup();
    const other = await fullGroup();

    const r = await api('DELETE', '/group', undefined, g.mentor.token);
    assert.equal(r.status, 200);
    assert.equal(r.body.role, 'mentee');
    assert.equal(r.body.inviteCode, null);
    await assertClosed(g);

    for (const who of [g.approved, g.pending]) {
      const told = await Notification.find({ userId: who.user._id, type: 'group_closed' });
      assert.deepEqual(told.map((n) => n.text), ['Mara Mentor closed the group. Your personal tasks are still here']);
    }
    assert.deepEqual(await titles(g.approved), ['Ann own']);
    assert.deepEqual(await titles(g.mentor), ['Mentor own']);
    // Another mentor's group is untouched
    assert.equal(await Task.countDocuments({ _id: { $in: other.taskIds } }), 2);
    assert.equal((await link(other.approved)).status, 'approved');

    const join = await api('POST', '/auth/join-mentor', { code: g.mentor.code }, (await person('Late')).token);
    assert.equal(join.status, 400);
  });

  test('only a mentor can close a group', async () => {
    const solo = await person('Solo');
    assert.equal((await api('DELETE', '/group', undefined, solo.token)).status, 403);
  });

  test('a mentor whose close was interrupted can close again', async () => {
    const g = await fullGroup();
    await User.updateOne({ _id: g.mentor.id }, { $unset: { inviteCode: 1 } });
    await User.updateOne({ _id: g.pending.id }, { $set: { mentorId: null, mentorLinkStatus: 'none' } });

    assert.equal((await api('DELETE', '/group', undefined, g.mentor.token)).status, 200);
    await assertClosed(g);
  });

  const steps = [
    ['progress', TaskProgress],
    ['notifications', Notification],
    ['tasks', Task],
  ] as const;
  for (const [name, model] of steps) {
    test(`a failure while deleting ${name} is repaired by closing again`, async () => {
      const g = await fullGroup();
      const log = mock.method(console, 'error', () => {});
      const broken = mock.method(model, 'deleteMany', () => {
        throw new Error('interrupted');
      });
      try {
        assert.equal((await api('DELETE', '/group', undefined, g.mentor.token)).status, 500);
      } finally {
        broken.mock.restore();
        log.mock.restore();
      }
      assert.equal((await api('DELETE', '/group', undefined, g.mentor.token)).status, 200);
      await assertClosed(g);
    });
  }

  test('only the files of the deleted tasks are released', async () => {
    const g = await fullGroup();
    const file = (publicId: string) => ({ publicId, kind: 'raw', name: 'a.pdf', size: 1, format: 'pdf', uploadedBy: g.mentor.user._id, at: new Date() });
    await Task.updateOne({ _id: g.taskIds[0] }, { $set: { attachments: [file('group-file')] } });
    await TaskProgress.updateOne({ taskId: g.taskIds[1] }, { $set: { attachments: [file('work-file')] } });
    await Task.updateOne({ _id: g.personal[0] }, { $set: { attachments: [file('own-file')] } });
    const destroyed: string[] = [];
    const saved = { ...storage };
    Object.assign(storage, { enabled: true, destroy: async (id: string) => void destroyed.push(id), url: () => '' });
    try {
      await closeGroup(g.mentor.user);
    } finally {
      Object.assign(storage, saved);
    }
    assert.deepEqual(destroyed.sort(), ['group-file', 'work-file']);
  });
});

describe('requests that race with closing', () => {
  /** Lets the group close just before the request under test writes to the user (User.findOneAndUpdate) */
  const closeBeforeLinking = (mentor: UserDoc) => {
    const original = (User.findOneAndUpdate as (...args: unknown[]) => unknown).bind(User);
    const stub = mock.method(User, 'findOneAndUpdate', (async (...args: unknown[]) => {
      stub.mock.restore();
      await closeGroup(mentor);
      return original(...args);
    }) as never);
    return stub;
  };

  test('a join request does not link to a closed group', async () => {
    const mentor = await newGroup();
    const mentee = await person('Racer');
    const stub = closeBeforeLinking(mentor.user);
    try {
      const r = await api('POST', '/auth/join-mentor', { code: mentor.code }, mentee.token);
      assert.equal(r.status, 400);
      assert.equal(r.body.message, 'Code is invalid or has expired');
    } finally {
      stub.mock.restore();
    }
    assert.deepEqual(await link(mentee), SOLO);
    assert.equal(await Notification.countDocuments({ userId: mentor.user._id, type: 'join_request' }), 0);
  });

  test('an approval does not restore a link that closing has removed', async () => {
    const mentor = await newGroup();
    const mentee = await person('Waiting');
    await join(mentee, mentor.code);

    // The group closes right after the approval has read the pending request
    const original = User.findOne.bind(User);
    const stub = mock.method(User, 'findOne', ((...args: Parameters<typeof original>) => {
      const query = original(...args);
      // Only the lookup of the pending request (findById, used to sign in, goes through findOne too)
      if (!(args[0] as Record<string, unknown> | undefined)?.mentorLinkStatus) return query;
      return (async () => {
        const found = await query;
        await closeGroup(mentor.user);
        return found;
      })();
    }) as never);
    try {
      assert.equal((await api('POST', `/mentor/mentees/${mentee.id}/approve`, undefined, mentor.token)).status, 404);
    } finally {
      stub.mock.restore();
    }
    assert.deepEqual(await link(mentee), SOLO);
  });

  for (const [action, method, path] of [
    ['a rejection', 'POST', '/reject'],
    ['a removal', 'DELETE', ''],
  ] as const) {
    test(`${action} does not undo a newer membership`, async () => {
      const [old, next] = [await newGroup('Old'), await newGroup('Next')];
      const mentee = await person('Mover');
      await join(mentee, old.code);
      const move = () => User.updateOne({ _id: mentee.id }, { mentorId: next.user._id, mentorLinkStatus: 'approved' });

      // The mentee moves on right after the pending request was read, or right before the link is taken away
      const isLookUp = (filter: unknown) => !!(filter as Record<string, unknown> | undefined)?.mentorLinkStatus;
      const read = User.findOne.bind(User);
      const write = (User.findOneAndUpdate as (...args: unknown[]) => unknown).bind(User);
      const stubs = [
        mock.method(User, 'findOne', ((...args: Parameters<typeof read>) => {
          const query = read(...args);
          return isLookUp(args[0]) ? query.exec().then(async (found) => (await move(), found)) : query;
        }) as never),
        mock.method(User, 'findOneAndUpdate', (async (...args: unknown[]) => {
          if (isLookUp(args[0])) await move();
          return write(...args);
        }) as never),
      ];
      try {
        assert.equal((await api(method, `/mentor/mentees/${mentee.id}${path}`, undefined, old.token)).status, 404);
      } finally {
        for (const stub of stubs) stub.mock.restore();
      }
      assert.deepEqual(await link(mentee), { mentorId: next.id, status: 'approved' });
      assert.equal(await Notification.countDocuments({ userId: mentee.user._id, type: { $in: ['join_rejected', 'removed_from_group'] } }), 0);
    });
  }

  test('the group code cannot be renewed once closing has removed it', async () => {
    const mentor = await newGroup();
    await User.updateOne({ _id: mentor.id }, { $unset: { inviteCode: 1 } });
    assert.equal((await api('POST', '/mentor/invite-code/rotate', undefined, mentor.token)).status, 400);
    assert.equal((await User.findById(mentor.id))!.inviteCode, undefined);
  });
});

describe('invite preview', () => {
  test('shows only the mentor name and whether the viewer is already in the group', async () => {
    const mentor = await newGroup('Nina Novak');
    const other = await newGroup('Nina Novak');
    const viewer = await person('Viewer');
    const preview = async () => {
      const r = await api('GET', `/group/invite/${mentor.code.toLowerCase()}`, undefined, viewer.token);
      assert.equal(r.status, 200);
      return r.body;
    };
    assert.deepEqual(await preview(), { mentorName: 'Nina Novak', joined: false });
    await User.updateOne({ _id: viewer.id }, { mentorId: other.id, mentorLinkStatus: 'approved' });
    assert.deepEqual(await preview(), { mentorName: 'Nina Novak', joined: false });
    await User.updateOne({ _id: viewer.id }, { mentorId: mentor.id });
    assert.deepEqual(await preview(), { mentorName: 'Nina Novak', joined: true });
  });

  test('needs a sign-in, and refuses unknown and demo codes', async () => {
    const viewer = await person('Viewer');
    await person('Demo Mentor', { role: 'mentor', inviteCode: 'GRP-DEMO-AAAA', isDemo: true });
    assert.equal((await api('GET', '/group/invite/GRP-DEMO-AAAA')).status, 401);
    const unknown = await api('GET', '/group/invite/GRP-NONE-NONE', undefined, viewer.token);
    assert.equal(unknown.status, 400);
    const demo = await api('GET', '/group/invite/GRP-DEMO-AAAA', undefined, viewer.token);
    assert.equal(demo.status, 400);
    assert.equal(demo.body.message, "This is the demo group and can't be joined.");
  });
});

describe('who cannot change groups', () => {
  test('demo accounts are read only', async () => {
    const mentor = await person('Demo Mentor', { role: 'mentor', inviteCode: 'GRP-DEMO-BBBB', isDemo: true });
    const mentee = await person('Demo Mentee', { mentorId: mentor.user._id, mentorLinkStatus: 'approved', isDemo: true });
    const solo = await person('Demo Solo', { isDemo: true });
    for (const [method, path, who] of [
      ['POST', '/group', solo],
      ['DELETE', '/group', mentor],
      ['POST', '/group/leave', mentee],
    ] as const) {
      const r = await api(method, path, undefined, who.token);
      assert.equal(r.status, 403, path);
      assert.equal(r.body.code, 'DEMO_READ_ONLY', path);
    }
  });

  test('a mentor cannot join another group', async () => {
    const a = await newGroup();
    const b = await newGroup();
    assert.equal((await api('POST', '/auth/join-mentor', { code: a.code }, b.token)).status, 403);
  });
});
