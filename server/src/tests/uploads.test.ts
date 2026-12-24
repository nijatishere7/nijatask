/**
 * File space: the quota of a user, the size Cloudinary reports after an upload and the daily cleanup.
 * The files live in a Map; signing and checking signatures is the real code with an invented secret.
 */
import './setupStorage';
import { after, afterEach, before, beforeEach, describe, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { v2 as cloudinary } from 'cloudinary';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { Types } from 'mongoose';
import { connectDB, disconnectDB } from '../config/db';
import { env } from '../config/env';
import { createApp } from '../app';
import { signToken } from '../middleware/auth';
import Notification from '../models/Notification';
import PushSubscription from '../models/PushSubscription';
import Task from '../models/Task';
import TaskProgress from '../models/TaskProgress';
import Upload from '../models/Upload';
import User from '../models/User';
import { uploadsFull } from '../services/capacity';
import { removeLeftovers } from '../services/cleanup';
import { highestShare, storage, type FileKind } from '../services/storage';

const MB = 1024 * 1024;
const HOUR = 3600_000;
const FULL = "You've used your 50 MB of file space. Delete some files to add more. Your Profile page shows what takes up space.";
const SECRET = 'test-storage-secret';

let mongo: MongoMemoryServer;
let server: Server;
let base = '';

const realStorage = { ...storage };
/** What the fake Cloudinary holds: `kind:publicId` → file */
const files = new Map<string, { bytes: number; format: string; createdAt: Date }>();
const has = (publicId: string, kind: FileKind = 'raw') => files.has(`${kind}:${publicId}`);

const api = async (method: string, path: string, body?: unknown, token?: string) => {
  const res = await fetch(`${base}/api${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: res.status === 204 ? null : await res.json() };
};

let count = 0;
const person = async (extra: Record<string, unknown> = {}) => {
  const n = ++count;
  const user = await User.create({ fullName: `Person ${n}`, email: `upload${n}@example.com`, googleId: `upl-${n}`, role: 'mentee', ...extra });
  return { user, id: String(user._id), token: signToken(user) };
};
type Person = Awaited<ReturnType<typeof person>>;

const inHours = (h: number) => new Date(Date.now() + h * HOUR).toISOString();
const sign = (who: Person, size: number, name = 'a.pdf') => api('POST', '/uploads/sign', { name, size }, who.token);
/** A signature and the "upload" with it; `real` = the size of the file that is really sent */
const upload = async (who: Person, size: number, { name = 'a.pdf', real = size, kind }: { name?: string; real?: number; kind?: FileKind } = {}) => {
  const r = await sign(who, size, name);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const ref = { publicId: r.body.publicId as string, kind: (kind ?? r.body.kind) as FileKind, name };
  files.set(`${ref.kind}:${ref.publicId}`, { bytes: real, format: name.split('.').pop()!, createdAt: new Date() });
  return ref;
};
/** Space taken up without a request each (a signature counts towards the hourly limit) */
const fill = (who: Person, bytes: number) =>
  Upload.create({ publicId: `nijatask/${who.id}/fill-${++count}.pdf`, userId: who.user._id, kind: 'raw', bytes, declared: bytes });
const used = async (who: Person) => (await Upload.find({ userId: who.user._id })).reduce((sum, u) => sum + u.bytes, 0);
const rowOf = (publicId: string) => Upload.findOne({ publicId });
const createTask = (who: Person, attachments: unknown[], extra: Record<string, unknown> = {}) =>
  api('POST', '/tasks', { title: 'Task', type: 'personal', deadline: inHours(48), attachments, ...extra }, who.token);

const nowS = () => Math.floor(Date.now() / 1000);
/** Posts to the notification address the way Cloudinary does */
const notifyRaw = async (body: string, headers: Record<string, string>) => {
  const res = await fetch(`${base}/api/internal/cloudinary`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body });
  return { status: res.status, body: await res.json() };
};
const signed = (body: string, timestamp = nowS(), algorithm = 'sha1') => ({
  'X-Cld-Timestamp': String(timestamp),
  'X-Cld-Signature': createHash(algorithm).update(body + timestamp + SECRET).digest('hex'),
});
const notice = (ref: { publicId: string; kind: FileKind }, bytes: number, extra: Record<string, unknown> = {}) =>
  JSON.stringify({ notification_type: 'upload', public_id: ref.publicId, resource_type: ref.kind, bytes, format: 'pdf', ...extra });
const report = (ref: { publicId: string; kind: FileKind }, bytes: number, extra?: Record<string, unknown>) => {
  const body = notice(ref, bytes, extra);
  return notifyRaw(body, signed(body));
};

const cleanup = async () => {
  const res = await fetch(`${base}/api/internal/cleanup-files`, { method: 'POST', headers: { Authorization: `Bearer ${process.env.CRON_SECRET}` } });
  assert.equal(res.status, 200);
  return res.json();
};
/** Makes the row (and the file, if there is one) older than the 24 hours an unused file is kept */
const age = async (ref: { publicId: string; kind: FileKind }) => {
  const old = new Date(Date.now() - 25 * HOUR);
  await Upload.collection.updateOne({ publicId: ref.publicId }, { $set: { createdAt: old } });
  const file = files.get(`${ref.kind}:${ref.publicId}`);
  if (file) file.createdAt = old;
};

before(async () => {
  mongo = await MongoMemoryServer.create();
  await connectDB(mongo.getUri('nijatask_uploads_test'));
  await Promise.all([User.init(), Upload.init()]);
  server = createApp().listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

beforeEach(() => {
  files.clear();
  Object.assign(storage, {
    enabled: true,
    inspect: async (publicId: string, kind: FileKind) => files.get(`${kind}:${publicId}`) ?? null,
    list: async (prefix: string, kind: FileKind) =>
      [...files]
        .filter(([key]) => key.startsWith(`${kind}:${prefix}`))
        .map(([key, f]) => ({ publicId: key.slice(kind.length + 1), createdAt: f.createdAt, bytes: f.bytes })),
    destroy: async (publicId: string, kind: FileKind) => void files.delete(`${kind}:${publicId}`),
    usedShare: async () => 0.1,
  });
});

afterEach(() => mock.restoreAll());

after(async () => {
  Object.assign(storage, realStorage);
  server?.close();
  await disconnectDB();
  await mongo?.stop();
});

describe('getting an upload signature', () => {
  test('the rules the client reads', async () => {
    const { body } = await api('GET', '/uploads/config', undefined, (await person()).token);
    assert.deepEqual(body.limits, { image: 10 * MB, video: 20 * MB, raw: 10 * MB });
    assert.equal(body.bytesPerUser, 50 * MB);
    assert.equal(body.extensions.zip, undefined);
  });

  test('someone without a mentor, or waiting for one, can upload', async () => {
    const mentor = await person({ role: 'mentor', inviteCode: 'UPLOAD-1' });
    for (const who of [await person(), await person({ mentorId: mentor.user._id, mentorLinkStatus: 'pending' })]) {
      const ref = await upload(who, 1000);
      const row = await rowOf(ref.publicId);
      assert.deepEqual([String(row!.userId), row!.kind, row!.bytes], [who.id, 'raw', 1000]);
      assert.equal((await createTask(who, [ref])).status, 201);
    }
  });

  test('a ZIP and a video over 20 MB are refused', async () => {
    const who = await person();
    assert.equal((await sign(who, 10, 'work.zip')).status, 400);
    const video = await sign(who, 21 * MB, 'talk.mp4');
    assert.equal(video.status, 400);
    assert.match(video.body.message, /at most 20 MB/);
    assert.equal(await used(who), 0);
    assert.equal((await sign(who, 20 * MB, 'talk.mp4')).status, 200);
  });

  test('the 21st signature in an hour is refused, for that user only', async () => {
    const who = await person();
    for (let i = 0; i < 20; i++) assert.equal((await sign(who, 10)).status, 200);
    const r = await sign(who, 10);
    assert.deepEqual([r.status, r.body.message], [429, 'Too many files uploaded in an hour. Try again in a little while']);
    assert.equal((await sign(await person(), 10)).status, 200);
  });

  test('50 MB fit, one byte more does not and leaves no trace', async () => {
    const who = await person();
    await fill(who, 40 * MB);
    assert.equal((await sign(who, 10 * MB)).status, 200);
    const r = await sign(who, 1);
    assert.deepEqual([r.status, r.body.message], [400, FULL]);
    assert.equal(await used(who), 50 * MB);
    assert.equal((await sign(await person(), 1)).status, 200);
  });

  test('requests made at once cannot pass the quota together', async () => {
    const who = await person();
    await fill(who, 40 * MB);
    const results = await Promise.all(Array.from({ length: 8 }, () => sign(who, 6 * MB)));
    assert.ok(results.every((r) => r.status === 200 || r.body.message === FULL));
    assert.ok(results.filter((r) => r.status === 200).length <= 1);
    assert.ok((await used(who)) <= 50 * MB);
  });
});

describe('the signed fields', () => {
  const fieldsOf = () => {
    const { signature, api_key, ...params } = storage.signUpload('nijatask/x/y', 'image', ['jpg']).fields as Record<string, string>;
    assert.equal(api_key, 'test-key');
    assert.equal(signature, cloudinary.utils.api_sign_request(params, SECRET));
    return params;
  };

  test('they name the address Cloudinary reports the upload to', () => {
    assert.equal(fieldsOf().notification_url, 'https://api.example.com/api/internal/cloudinary');
  });

  test('without a public address there is none', () => {
    const settings = env as { publicUrl: string | null };
    const saved = settings.publicUrl;
    settings.publicUrl = null;
    try {
      assert.equal('notification_url' in fieldsOf(), false);
    } finally {
      settings.publicUrl = saved;
    }
  });
});

describe('the upload notification', () => {
  test('a wrong or missing signature, an old one and disabled storage look like an unknown route', async () => {
    const who = await person();
    const ref = await upload(who, 1000, { real: 30 * MB });
    const body = notice(ref, 30 * MB);
    const good = signed(body);
    const unknown = await api('POST', '/internal/nothing-here', {});
    assert.equal(unknown.status, 404);

    const cases: Record<string, [string, Record<string, string>]> = {
      'no headers': [body, {}],
      'no signature': [body, { 'X-Cld-Timestamp': good['X-Cld-Timestamp'] }],
      'no timestamp': [body, { 'X-Cld-Signature': good['X-Cld-Signature'] }],
      'another signature': [body, { ...good, 'X-Cld-Signature': 'a'.repeat(40) }],
      'not a digest': [body, { ...good, 'X-Cld-Signature': 'x' }],
      'another body': [notice(ref, 5), good],
      'another time': [body, { ...good, 'X-Cld-Timestamp': String(nowS() - 1) }],
      'a time that is no number': [body, { 'X-Cld-Timestamp': 'NaN', 'X-Cld-Signature': createHash('sha1').update(`${body}NaN${SECRET}`).digest('hex') }],
      'older than 2 hours': [body, signed(body, nowS() - 2 * 3600 - 5)],
      'no body': ['', {}],
    };
    for (const [name, [text, headers]] of Object.entries(cases)) assert.deepEqual(await notifyRaw(text, headers), unknown, name);

    storage.enabled = false;
    assert.deepEqual(await notifyRaw(body, good), unknown);
    storage.enabled = true;
    assert.ok(has(ref.publicId));
    assert.equal((await rowOf(ref.publicId))!.bytes, 1000);
  });

  test('the size is limited', async () => {
    const body = JSON.stringify({ text: 'x'.repeat(60_000) });
    assert.equal((await notifyRaw(body, signed(body))).status, 413);
  });

  test('a file that is really too large is deleted, and so is its row', async () => {
    const who = await person();
    for (const [name, real] of [['a.pdf', 10 * MB + 1], ['a.jpg', 11 * MB], ['a.mp4', 21 * MB]] as const) {
      const ref = await upload(who, 1000, { name, real });
      assert.equal((await report(ref, real)).status, 200);
      assert.equal(has(ref.publicId, ref.kind), false, name);
      assert.equal(await rowOf(ref.publicId), null, name);
    }
  });

  test('a file that really does not fit the quota is deleted', async () => {
    const who = await person();
    await fill(who, 45 * MB);
    const ref = await upload(who, 1000, { real: 6 * MB });
    assert.equal((await report(ref, 6 * MB)).status, 200);
    assert.equal(has(ref.publicId), false);
    assert.equal(await used(who), 45 * MB);
  });

  test('an allowed size is corrected, however often it is reported; SHA-256 is accepted', async () => {
    const who = await person();
    const ref = await upload(who, 1000, { real: 2 * MB });
    const body = notice(ref, 2 * MB);
    for (const algorithm of ['sha1', 'sha256', 'sha1']) {
      assert.equal((await notifyRaw(body, signed(body, nowS(), algorithm))).status, 200);
      assert.equal(await used(who), 2 * MB);
    }
    assert.ok(has(ref.publicId));
  });

  test('a file sent as declared is safe while another request goes over the quota', async () => {
    const who = await person();
    const ref = await upload(who, 5 * MB);
    // Another signature request has added its row and not taken it back yet
    await fill(who, 49 * MB);
    assert.equal((await report(ref, 5 * MB)).status, 200);
    assert.ok(has(ref.publicId));
    assert.ok(await rowOf(ref.publicId));
  });

  test('files without a row, outside the folder and other events are left alone', async () => {
    const who = await person();
    const ref = await upload(who, 1000, { real: 30 * MB });
    const strangers = [`nijatask/${who.id}/unknown.pdf`, 'elsewhere/file.pdf'];
    for (const publicId of strangers) files.set(`raw:${publicId}`, { bytes: 30 * MB, format: 'pdf', createdAt: new Date() });
    await Upload.create({ publicId: 'elsewhere/file.pdf', userId: who.user._id, kind: 'raw', bytes: 1, declared: 1 });

    for (const publicId of strangers) assert.equal((await report({ publicId, kind: 'raw' }, 30 * MB)).status, 200);
    assert.equal((await report(ref, 30 * MB, { notification_type: 'delete' })).status, 200);
    for (const odd of ['[]', '{}', '{"notification_type":"upload"}']) assert.equal((await notifyRaw(odd, signed(odd))).status, 200, odd);
    assert.equal(files.size, 3);
  });

  test('a file sent as another kind than signed for is deleted; the row stays with the right one', async () => {
    const who = await person();
    const ref = await upload(who, 1000);
    const video = { ...ref, kind: 'video' as const };
    files.set(`video:${ref.publicId}`, { bytes: 90 * MB, format: 'mp4', createdAt: new Date() });
    assert.equal((await report(video, 90 * MB)).status, 200);
    assert.equal(has(ref.publicId, 'video'), false);
    assert.ok(has(ref.publicId));
    assert.equal((await rowOf(ref.publicId))!.bytes, 1000);
  });

  test('an attached file is never deleted', async () => {
    const who = await person();
    const ref = await upload(who, 1000);
    assert.equal((await createTask(who, [ref])).status, 201);
    await fill(who, 50 * MB);
    assert.equal((await report(ref, 2000)).status, 200);
    assert.ok(has(ref.publicId));
    assert.equal((await rowOf(ref.publicId))!.bytes, 2000);
  });

  test('if the file cannot be deleted, the row stays and Cloudinary may try again', async () => {
    mock.method(console, 'error', () => {});
    const who = await person();
    const ref = await upload(who, 1000, { real: 12 * MB });
    const { destroy } = storage;
    storage.destroy = async () => Promise.reject(new Error('storage down'));
    assert.equal((await report(ref, 12 * MB)).status, 500);
    assert.equal(await used(who), 12 * MB);
    storage.destroy = destroy;
    assert.equal((await report(ref, 12 * MB)).status, 200);
    assert.equal(await used(who), 0);
  });
});

describe('attaching a file', () => {
  test('the real size is what counts, also when no notification came', async () => {
    const who = await person();
    const ref = await upload(who, 1000, { real: 3 * MB });
    assert.equal((await createTask(who, [ref])).status, 201);
    assert.equal(await used(who), 3 * MB);
  });

  test('a file declared smaller than it is cannot pass the quota', async () => {
    const who = await person();
    await fill(who, 45 * MB);
    const ref = await upload(who, 1000, { real: 6 * MB });
    const r = await createTask(who, [ref]);
    assert.deepEqual([r.status, r.body.message], [400, FULL]);
    assert.equal(has(ref.publicId), false);
    assert.equal(await used(who), 45 * MB);
  });

  test('a file sent again with an old signature counts again', async () => {
    const who = await person();
    const ref = await upload(who, 1000);
    await Upload.deleteOne({ publicId: ref.publicId });
    assert.equal((await createTask(who, [ref])).status, 201);
    assert.equal(await used(who), 1000);
  });

  test('it must be of the kind it was signed for', async () => {
    const who = await person();
    const ref = await upload(who, 1000, { name: 'a.jpg' });
    files.set(`video:${ref.publicId}`, { bytes: 15 * MB, format: 'mp4', createdAt: new Date() });
    assert.equal((await createTask(who, [{ ...ref, kind: 'video', name: 'a.mp4' }])).status, 400);
    assert.equal((await createTask(who, [ref])).status, 201);
  });

  test('a file that breaks today’s limits but is in use elsewhere is not deleted', async () => {
    const who = await person();
    const ref = await upload(who, 1000, { name: 'old.mp4', real: 40 * MB });
    const old = { ...ref, size: 40 * MB, format: 'mp4', uploadedBy: who.user._id, at: new Date() };
    await Task.create({ title: 'Old', type: 'personal', creatorId: who.user._id, deadline: new Date(), attachments: [old] });
    assert.equal((await createTask(who, [ref])).status, 400);
    assert.ok(has(ref.publicId, 'video'));
  });

  test('a ZIP that is already attached stays and can be downloaded', async () => {
    const who = await person();
    const zip = { publicId: `nijatask/${who.id}/old.zip`, kind: 'raw' as const, name: 'old.zip' };
    const task = await Task.create({
      title: 'Old', type: 'personal', creatorId: who.user._id, deadline: new Date(inHours(48)),
      attachments: [{ ...zip, size: 5, format: 'zip', uploadedBy: who.user._id, at: new Date() }],
    });
    const r = await api('PATCH', `/tasks/${task._id}`, { title: 'Renamed', attachments: [zip] }, who.token);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const [shown] = (await api('GET', '/tasks', undefined, who.token)).body[0].attachments;
    assert.equal(shown.name, 'old.zip');
    assert.match(shown.downloadUrl, /old\.zip/);
  });
});

describe('looking files up at Cloudinary', () => {
  const invented = (who: Person, n: number) => Array.from({ length: n }, () => ({ publicId: `nijatask/${who.id}/none-${++count}.pdf`, kind: 'raw', name: 'a.pdf' }));

  test('40 per user and hour, counted before the look-up; files already on the task do not count', async () => {
    const who = await person();
    const kept = await upload(who, 1000);
    const task = (await createTask(who, [kept])).body;
    const inspect = mock.method(storage, 'inspect');
    for (let i = 0; i < 39; i++) assert.equal((await createTask(who, invented(who, 1))).status, 400);
    assert.equal(inspect.mock.callCount(), 39);

    const late = await upload(who, 1000);
    const r = await createTask(who, [late]);
    assert.deepEqual([r.status, r.body.message], [429, 'Too many files attached in an hour. Try again in a little while']);
    assert.equal(inspect.mock.callCount(), 39);
    // Nothing is lost: the file waits for the next try, and a refused made-up name leaves no row
    assert.ok(has(late.publicId) && (await rowOf(late.publicId)));
    const [fake] = invented(who, 1);
    assert.equal((await createTask(who, [fake])).status, 429);
    assert.equal(await rowOf(fake.publicId), null);

    assert.equal((await api('PATCH', `/tasks/${task._id}`, { title: 'Renamed', attachments: [kept] }, who.token)).status, 200);
    const other = await person();
    assert.equal((await createTask(other, [await upload(other, 1000)])).status, 201);
  });

  test('users without a Google account are counted apart', async () => {
    const [who, other] = [await person({ googleId: undefined }), await person({ googleId: undefined })];
    for (let i = 0; i < 40; i++) assert.equal((await createTask(who, invented(who, 1))).status, 400);
    assert.equal((await createTask(who, invented(who, 1))).status, 429);
    assert.equal((await createTask(other, invented(other, 1))).status, 400);
  });

  test('when Cloudinary does not answer, the user is told so and can try again', async () => {
    const log = mock.method(console, 'error', () => {});
    const who = await person();
    const ref = await upload(who, 1000);
    const { inspect } = storage;
    storage.inspect = async () => Promise.reject(new Error('rate limited'));
    const r = await createTask(who, [ref]);
    assert.deepEqual([r.status, r.body.message], [503, "The file storage isn't answering right now. Try again in a few minutes."]);
    assert.equal(log.mock.callCount(), 1);
    storage.inspect = inspect;
    assert.equal((await createTask(who, [ref])).status, 201);
  });
});

describe('a file declared smaller than it is, with requests that overlap', () => {
  const REAL = 10 * MB;
  /** 45 MB used and a 10 MB file that was declared as 1000 bytes */
  const cheat = async () => {
    const who = await person();
    const filler = await fill(who, 45 * MB);
    return { who, filler, ref: await upload(who, 1000, { real: REAL }) };
  };
  const refusedAll = async (who: Person, ref: { publicId: string }, results: { status: number; body: { message: string } }[]) => {
    for (const r of results) assert.equal(r.status, 400, JSON.stringify(r.body));
    assert.equal(await Task.countDocuments({ creatorId: who.user._id }), 0);
    assert.equal(has(ref.publicId), false);
    assert.equal(await used(who), 45 * MB);
  };
  /** The next destroy waits until it is let go */
  const holdDestroy = () => {
    const { destroy } = storage;
    let started = () => {};
    let release = () => {};
    const isStarted = new Promise<void>((resolve) => (started = resolve));
    const isReleased = new Promise<void>((resolve) => (release = resolve));
    storage.destroy = async (publicId, kind) => {
      started();
      await isReleased;
      await destroy(publicId, kind);
    };
    return { isStarted, release: () => release() };
  };

  test('attached several times at once', async () => {
    const { inspect } = storage;
    storage.inspect = async (publicId, kind) => {
      await new Promise((resolve) => setTimeout(resolve, 10));
      return inspect(publicId, kind);
    };
    for (let run = 0; run < 10; run++) {
      const { who, ref } = await cheat();
      await refusedAll(who, ref, await Promise.all([1, 2, 3].map(() => createTask(who, [ref]))));
    }
  });

  test('attached after the notification stored the size', async () => {
    mock.method(console, 'error', () => {});
    const { who, ref } = await cheat();
    const { destroy } = storage;
    storage.destroy = async () => Promise.reject(new Error('storage down'));
    assert.equal((await report(ref, REAL)).status, 500);
    assert.equal((await createTask(who, [ref])).body.message, FULL);
    assert.ok(has(ref.publicId));
    // Cloudinary tries again
    storage.destroy = destroy;
    assert.equal((await report(ref, REAL)).status, 200);
    await refusedAll(who, ref, []);
  });

  test('attached while the notification is destroying it, also if space is freed meanwhile', async () => {
    const { who, filler, ref } = await cheat();
    const hold = holdDestroy();
    const reported = report(ref, REAL);
    await hold.isStarted;
    await Upload.deleteOne({ _id: filler._id });
    const attaching = createTask(who, [ref]);
    // Time for the attach to reach its decision while the file still exists
    await new Promise((resolve) => setTimeout(resolve, 50));
    hold.release();
    assert.equal((await reported).status, 200);
    assert.equal((await attaching).status, 400);
    assert.equal(await Task.countDocuments({ creatorId: who.user._id }), 0);
    assert.deepEqual([has(ref.publicId), await used(who)], [false, 0]);
  });

  test('attached after it was looked up but before it was destroyed', async () => {
    const { who, filler, ref } = await cheat();
    const { inspect } = storage;
    storage.inspect = async (publicId, kind) => {
      const info = await inspect(publicId, kind);
      assert.equal((await report(ref, REAL)).status, 200);
      await Upload.deleteOne({ _id: filler._id });
      return info;
    };
    assert.equal((await createTask(who, [ref])).status, 400);
    assert.equal(await Task.countDocuments({ creatorId: who.user._id }), 0);
    assert.deepEqual([has(ref.publicId), await used(who)], [false, 0]);
  });

  test('attached after the daily cleanup corrected the size', async () => {
    const { who, ref } = await cheat();
    await cleanup();
    assert.equal((await rowOf(ref.publicId))!.bytes, REAL);
    const r = await createTask(who, [ref]);
    assert.equal(r.body.message, FULL);
    await refusedAll(who, ref, [r]);
  });

  test('once it was let in, a notification does not destroy it before the task is saved', async () => {
    const who = await person();
    const ref = await upload(who, 1000, { real: REAL });
    const create = Task.create.bind(Task) as (doc: unknown) => Promise<unknown>;
    mock.method(Task, 'create', (async (doc: unknown) => {
      await fill(who, 49 * MB);
      assert.equal((await report(ref, REAL)).status, 200);
      return create(doc);
    }) as never);
    assert.equal((await createTask(who, [ref])).status, 201);
    assert.ok(has(ref.publicId));
  });

  test('without a row, attaches at once get no database error and count the file once', async () => {
    for (let run = 0; run < 20; run++) {
      const who = await person();
      const ref = await upload(who, 1000);
      await Upload.deleteOne({ publicId: ref.publicId });
      const results = await Promise.all([1, 2, 3, 4].map(() => createTask(who, [ref])));
      for (const r of results) assert.equal(r.status, 201, JSON.stringify(r.body));
      assert.equal(await used(who), 1000);
    }
    const { who, ref } = await cheat();
    await Upload.deleteOne({ publicId: ref.publicId });
    await refusedAll(who, ref, await Promise.all([1, 2, 3].map(() => createTask(who, [ref]))));
  });

  test('a file that was never uploaded leaves no row', async () => {
    const who = await person();
    const ref = { publicId: `nijatask/${who.id}/invented.pdf`, kind: 'raw', name: 'a.pdf' };
    assert.equal((await createTask(who, [ref])).status, 400);
    assert.equal(await rowOf(ref.publicId), null);
  });
});

describe('when a file is deleted its space is free again', () => {
  const group = async () => {
    const mentor = await person({ role: 'mentor', inviteCode: `UPL-${count}` });
    const mentee = await person({ mentorId: mentor.user._id, mentorLinkStatus: 'approved' });
    return { mentor, mentee };
  };

  test('a removed file, and a submission whose task the mentor deletes', async () => {
    const { mentor, mentee } = await group();
    const [material, extra] = [await upload(mentor, 100), await upload(mentor, 200)];
    const task = (await createTask(mentor, [material, extra], { type: 'group' })).body;
    assert.equal((await api('PATCH', `/tasks/${task._id}`, { attachments: [material] }, mentor.token)).status, 200);
    assert.equal(await used(mentor), 100);

    const work = await upload(mentee, 300);
    assert.equal((await api('POST', `/tasks/${task._id}/submit`, { attachments: [work] }, mentee.token)).status, 200);
    assert.equal(await used(mentee), 300);
    assert.equal((await api('DELETE', `/tasks/${task._id}`, undefined, mentor.token)).status, 200);
    assert.deepEqual([await used(mentor), await used(mentee), files.size], [0, 0, 0]);
  });

  test('if the file could not be deleted it keeps counting, until the cleanup deletes it', async () => {
    mock.method(console, 'error', () => {});
    const who = await person();
    const ref = await upload(who, 500);
    const task = (await createTask(who, [ref])).body;
    const { destroy } = storage;
    storage.destroy = async () => Promise.reject(new Error('storage down'));
    assert.equal((await api('DELETE', `/tasks/${task._id}`, undefined, who.token)).status, 200);
    assert.equal(await used(who), 500);
    storage.destroy = destroy;
    await age(ref);
    await cleanup();
    assert.equal(await used(who), 0);
  });

  test('a deleted account leaves no rows; its files go without a listing, or with the daily cleanup', async () => {
    mock.method(console, 'error', () => {});
    const who = await person();
    const [stuck, doc, unknown] = [await upload(who, 100, { name: 'a.png' }), await upload(who, 100), await upload(who, 100)];
    await Upload.deleteOne({ publicId: unknown.publicId });
    // Signed for but never uploaded
    await sign(who, 100);
    const list = mock.method(storage, 'list');
    const { destroy } = storage;
    storage.destroy = async (publicId, kind) => (kind === 'image' ? Promise.reject(new Error('storage down')) : destroy(publicId, kind));
    assert.equal((await api('DELETE', '/auth/me', { confirm: 'DELETE' }, who.token)).status, 204);
    assert.equal(list.mock.callCount(), 0);
    assert.equal(has(doc.publicId), false);
    assert.equal(await Upload.countDocuments({ userId: who.user._id }), 0);

    // One that could not be deleted and one without a row: nothing in the database names them any more
    storage.destroy = destroy;
    assert.deepEqual([has(stuck.publicId, 'image'), has(unknown.publicId)], [true, true]);
    for (const ref of [stuck, unknown]) await age(ref);
    await cleanup();
    assert.deepEqual([has(stuck.publicId, 'image'), has(unknown.publicId)], [false, false]);
  });
});

describe('files on tasks of former groups', () => {
  const newMentor = () => person({ role: 'mentor', inviteCode: `UPF-${count}` });
  const link = (who: Person, mentor: Person | null) =>
    User.updateOne({ _id: who.id }, { mentorId: mentor?.user._id ?? null, mentorLinkStatus: mentor ? 'approved' : 'none' });
  const hand = async (who: Person, task: { _id: string }, attachments: unknown[]) => {
    const r = await api('POST', `/tasks/${task._id}/submit`, { submissionNote: 'my work', attachments }, who.token);
    assert.equal(r.status, 200, JSON.stringify(r.body));
  };
  const space = async (who: Person) => {
    const r = await api('GET', '/uploads/space', undefined, who.token);
    assert.equal(r.status, 200);
    return r.body;
  };
  const deleteFormer = (who: Person) => api('DELETE', '/uploads/former', undefined, who.token);
  const filesOf = async (task: { _id: string }, who: Person) =>
    (await TaskProgress.findOne({ taskId: task._id, menteeId: who.user._id }))!.attachments.map((a) => a.publicId);

  /** A mentee with files on a group and a private task of a mentor they left, and on a task of the current one */
  const moved = async () => {
    const [old, current, mentee] = [await newMentor(), await newMentor(), await person()];
    await link(mentee, old);
    const material = await upload(old, 7000);
    const group = (await createTask(old, [material], { type: 'group' })).body;
    const own = (await createTask(old, [], { type: 'private', assignedToId: mentee.id })).body;
    const [a, b] = [await upload(mentee, 100), await upload(mentee, 200)];
    await hand(mentee, group, [a]);
    await hand(mentee, own, [b]);
    await link(mentee, current);
    const here = (await createTask(current, [], { type: 'group' })).body;
    const c = await upload(mentee, 400);
    await hand(mentee, here, [c]);
    const d = await upload(mentee, 800);
    await createTask(mentee, [d]);
    return { old, current, mentee, material, group, own, here, a, b, c, d };
  };

  test('the space in use, and how much of it is on tasks the user no longer sees', async () => {
    const { mentee, old } = await moved();
    assert.deepEqual(await space(mentee), { usedBytes: 1500, limitBytes: 50 * MB, formerFiles: 2, formerBytes: 300 });
    assert.deepEqual(await space(old), { usedBytes: 7000, limitBytes: 50 * MB, formerFiles: 0, formerBytes: 0 });
    // Without any group, and as a mentor of an own one, every group is a former one
    await link(mentee, null);
    assert.equal((await space(mentee)).formerBytes, 700);
    assert.equal((await api('POST', '/group', undefined, mentee.token)).status, 200);
    assert.equal((await space(mentee)).formerBytes, 700);
    assert.deepEqual(await space(await person()), { usedBytes: 0, limitBytes: 50 * MB, formerFiles: 0, formerBytes: 0 });
  });

  test('back in the group they are not former any more', async () => {
    const { mentee, old } = await moved();
    await link(mentee, old);
    const { formerBytes, formerFiles } = await space(mentee);
    assert.deepEqual([formerFiles, formerBytes], [1, 400]);
  });

  test('deleting takes those files only, and leaves the text', async () => {
    const { mentee, old, material, group, own, here, a, b, c, d } = await moved();
    // Another mentee of the old mentor
    const stays = await person();
    await link(stays, old);
    const theirs = await upload(stays, 50);
    await hand(stays, group, [theirs]);

    const r = await deleteFormer(mentee);
    assert.deepEqual([r.status, r.body], [200, { usedBytes: 1200, limitBytes: 50 * MB, formerFiles: 0, formerBytes: 0 }]);
    assert.deepEqual([a, b].map((f) => has(f.publicId)), [false, false]);
    assert.deepEqual([material, theirs, c, d].map((f) => has(f.publicId)), [true, true, true, true]);
    assert.deepEqual([await filesOf(group, mentee), await filesOf(own, mentee), await filesOf(here, mentee)], [[], [], [c.publicId]]);
    assert.deepEqual(await filesOf(group, stays), [theirs.publicId]);
    const row = (await TaskProgress.findOne({ taskId: own._id, menteeId: mentee.user._id }))!;
    assert.deepEqual([row.status, row.submissionNote, row.history.length], ['submitted', 'my work', 1]);
    assert.equal((await Task.findById(group._id))!.attachments.length, 1);
    assert.equal((await deleteFormer(mentee)).status, 200);
  });

  test('a file that is used elsewhere too stays and is not counted', async () => {
    const { mentee, here, a, b, c } = await moved();
    await hand(mentee, here, [c, a]);
    await createTask(mentee, [b]);
    assert.equal((await space(mentee)).formerFiles, 0);
    assert.equal((await deleteFormer(mentee)).status, 200);
    assert.ok(has(a.publicId) && has(b.publicId));
  });

  /** Runs `change` once, while the first file is being deleted */
  const meanwhile = (change: (deleting: string) => Promise<unknown>) => {
    const { destroy } = storage;
    storage.destroy = async (publicId, kind) => {
      storage.destroy = destroy;
      await change(publicId);
      await destroy(publicId, kind);
    };
  };

  test('approved again while the first file is being deleted, the other one stays', async () => {
    const { mentee, old, group, own, a, b, c } = await moved();
    meanwhile(() => link(mentee, old));
    const r = await deleteFormer(mentee);
    // The answer is about the group they are in now: what they handed in to the other mentor is the former part
    assert.deepEqual([r.status, r.body.formerFiles, r.body.formerBytes], [200, 1, 400]);
    const left = [a, b].filter((f) => has(f.publicId)).map((f) => f.publicId);
    assert.equal(left.length, 1);
    assert.deepEqual([...(await filesOf(group, mentee)), ...(await filesOf(own, mentee))], left);
    assert.ok(has(c.publicId));
  });

  test('a file attached to another task while the first one is being deleted stays', async () => {
    const { mentee, a, b } = await moved();
    let kept = a;
    meanwhile(async (deleting) => {
      kept = deleting === a.publicId ? b : a;
      assert.equal((await createTask(mentee, [kept])).status, 201);
    });
    assert.equal((await deleteFormer(mentee)).status, 200);
    assert.deepEqual([a, b].filter((f) => has(f.publicId)), [kept]);
  });

  test('if a file cannot be deleted the others still go, and trying again finishes it', async () => {
    mock.method(console, 'error', () => {});
    const { mentee, group, own, a, b } = await moved();
    const { destroy } = storage;
    storage.destroy = async (publicId, kind) => (publicId === a.publicId ? Promise.reject(new Error('storage down')) : destroy(publicId, kind));
    const r = await deleteFormer(mentee);
    assert.deepEqual([r.status, r.body.message], [503, 'Some files could not be deleted. Try again in a few minutes.']);
    assert.deepEqual([has(a.publicId), has(b.publicId)], [true, false]);
    assert.deepEqual([await filesOf(group, mentee), await filesOf(own, mentee)], [[a.publicId], []]);
    storage.destroy = destroy;
    assert.equal((await deleteFormer(mentee)).body.usedBytes, 1200);
  });

  test('an interruption after the file is gone is repaired by trying again', async () => {
    mock.method(console, 'error', () => {});
    const { mentee, group } = await moved();
    const stub = mock.method(TaskProgress, 'updateMany', () => {
      throw new Error('connection lost');
    });
    assert.equal((await deleteFormer(mentee)).status, 503);
    stub.mock.restore();
    // The files take up nothing now, but the submissions still name them
    const left = await space(mentee);
    assert.deepEqual([left.formerFiles, left.formerBytes], [2, 0]);
    assert.equal((await deleteFormer(mentee)).status, 200);
    assert.deepEqual(await filesOf(group, mentee), []);
  });

  test('a demo account cannot, and without file storage nothing changes', async () => {
    const demo = await person({ isDemo: true });
    for (const r of [await api('GET', '/uploads/space', undefined, demo.token), await deleteFormer(demo)]) {
      assert.deepEqual([r.status, r.body.code], [403, 'DEMO_READ_ONLY']);
    }
    const { mentee, group, a } = await moved();
    storage.enabled = false;
    assert.equal((await deleteFormer(mentee)).status, 503);
    assert.deepEqual(await filesOf(group, mentee), [a.publicId]);
  });
});

describe('the daily cleanup', () => {
  test('unused files and rows without a file go after 24 hours; used and fresh ones stay', async () => {
    const who = await person();
    const unused = await upload(who, 100);
    const attached = await upload(who, 100);
    assert.equal((await createTask(who, [attached])).status, 201);
    const cancelled = await upload(who, 100);
    files.delete(`raw:${cancelled.publicId}`);
    for (const ref of [unused, attached, cancelled]) await age(ref);
    const fresh = await upload(who, 100);
    const uploading = (await sign(who, 100)).body;

    const r = await cleanup();
    assert.equal(r.failed, 0);
    assert.equal(has(unused.publicId), false);
    const left = (await Upload.find({ userId: who.user._id })).map((u) => u.publicId).sort();
    assert.deepEqual(left, [attached, fresh, uploading].map((ref) => ref.publicId).sort());
    assert.ok(has(attached.publicId) && has(fresh.publicId));
  });

  test('sizes are corrected; fresh files that are too large or of the wrong kind go at once', async () => {
    const who = await person();
    const wrong = await upload(who, 100, { real: 4 * MB });
    const large = await upload(who, 100, { real: 11 * MB });
    const other = await upload(who, 100);
    files.set(`video:${other.publicId}`, { bytes: 5, format: 'mp4', createdAt: new Date() });

    await cleanup();
    assert.equal((await rowOf(wrong.publicId))!.bytes, 4 * MB);
    assert.equal(has(large.publicId), false);
    assert.equal(await rowOf(large.publicId), null);
    assert.equal(has(other.publicId, 'video'), false);
    assert.ok(has(other.publicId) && (await rowOf(other.publicId)));
  });

  test('a kind that cannot be listed keeps its rows and does not stop the others', async () => {
    mock.method(console, 'error', () => {});
    const who = await person();
    const image = await upload(who, 100, { name: 'a.png' });
    const doc = await upload(who, 100);
    for (const ref of [image, doc]) await age(ref);
    const { list } = storage;
    storage.list = async (prefix, kind) => (kind === 'image' ? Promise.reject(new Error('listing failed')) : list(prefix, kind));
    const r = await cleanup();
    assert.ok(r.failed >= 1);
    assert.ok(await rowOf(image.publicId));
    assert.equal(await rowOf(doc.publicId), null);
  });
});

describe('what a deleted account left behind', () => {
  const leaveTraces = async (userId: Types.ObjectId, by: Types.ObjectId) => {
    const mentorId = new Types.ObjectId();
    const { _id: taskId } = await Task.create({ title: 'Group', type: 'group', creatorId: mentorId, mentorId, deadline: new Date() });
    await Task.create({ title: 'Own', type: 'personal', creatorId: userId, deadline: new Date() });
    await TaskProgress.create({ taskId, menteeId: userId });
    await Notification.create({ userId, type: 'comment', text: 'x', actorId: by });
    await PushSubscription.create({ userId, endpoint: `https://push.test/${userId}`, keys: { p256dh: 'a', auth: 'b' } });
  };
  const traces = async (userId: Types.ObjectId) =>
    (await Task.countDocuments({ creatorId: userId })) +
    (await TaskProgress.countDocuments({ menteeId: userId })) +
    (await Notification.countDocuments({ userId })) +
    (await PushSubscription.countDocuments({ userId }));

  test('it is removed; nothing of an existing user is touched, nor the members of a task', async () => {
    const here = await person({ role: 'mentor', inviteCode: 'UPL-LEFT' });
    const gone = new Types.ObjectId();
    await leaveTraces(gone, here.user._id);
    await leaveTraces(here.user._id, gone);
    const group = await Task.create({ title: 'Selected', type: 'group', creatorId: here.user._id, mentorId: here.user._id, memberIds: [gone], deadline: new Date() });

    await cleanup();
    assert.equal(await traces(gone), 0);
    assert.equal(await traces(here.user._id), 5);
    assert.deepEqual((await Task.findById(group._id))!.memberIds.map(String), [String(gone)]);
  });

  test('nothing goes when the users cannot be read, or when there are none (a restore is running)', async () => {
    const who = await person();
    const gone = new Types.ObjectId();
    await leaveTraces(gone, who.user._id);

    const find = mock.method(User, 'find', () => {
      throw new Error('connection lost');
    });
    await assert.rejects(removeLeftovers(), /connection lost/);
    const log = mock.method(console, 'error', () => {});
    assert.equal((await cleanup()).failed, 1);
    storage.enabled = false;
    assert.equal((await cleanup()).failed, 1);
    assert.ok(log.mock.callCount() >= 1);
    find.mock.restore();
    assert.equal(await traces(gone), 4);

    const users = await User.collection.find().toArray();
    await User.collection.deleteMany({});
    await removeLeftovers();
    await User.collection.insertMany(users);
    assert.equal(await traces(gone), 4);
    await removeLeftovers();
    assert.equal(await traces(gone), 0);
  });
});

describe('submissions of a task that is gone', () => {
  const attachment = (ref: { publicId: string; kind: FileKind; name: string }, who: Person) =>
    ({ ...ref, size: 100, format: 'pdf', uploadedBy: who.user._id, at: new Date() });
  const orphan = async () => {
    const who = await person();
    const ref = await upload(who, 100);
    await TaskProgress.create({ taskId: new Types.ObjectId(), menteeId: who.user._id, attachments: [attachment(ref, who)] });
    return { who, ref };
  };
  const rows = (who: Person) => TaskProgress.countDocuments({ menteeId: who.user._id });

  test('they go with their files, unless the file is used elsewhere; others stay', async () => {
    const { who, ref } = await orphan();
    const shared = await orphan();
    assert.equal((await createTask(shared.who, [shared.ref])).status, 201);
    const mentor = await person({ role: 'mentor', inviteCode: 'UPL-GONE' });
    const mentee = await person({ mentorId: mentor.user._id, mentorLinkStatus: 'approved' });
    assert.equal((await createTask(mentor, [], { type: 'group' })).status, 201);

    assert.equal((await cleanup()).failed, 0);
    assert.deepEqual([await rows(who), await rows(shared.who), await rows(mentee)], [0, 0, 1]);
    assert.deepEqual([has(ref.publicId), await used(who)], [false, 0]);
    assert.ok(has(shared.ref.publicId));
  });

  test('nothing goes when the tasks cannot be read, or when there are none (a restore is running)', async () => {
    const { who, ref } = await orphan();
    const find = mock.method(Task, 'find', () => {
      throw new Error('connection lost');
    });
    await assert.rejects(removeLeftovers(), /connection lost/);
    find.mock.restore();
    assert.equal(await rows(who), 1);

    const tasks = await Task.collection.find().toArray();
    await Task.collection.deleteMany({});
    await removeLeftovers();
    assert.equal(await rows(who), 1);
    await Task.collection.insertMany(tasks);
    await removeLeftovers();
    assert.deepEqual([await rows(who), has(ref.publicId)], [0, false]);
  });
});

describe('a full file storage', () => {
  let clock = Date.now() + 10 * HOUR;
  const expire = () => {
    mock.timers.reset();
    clock += HOUR;
    mock.timers.enable({ apis: ['Date'], now: clock });
  };
  afterEach(() => mock.timers.reset());

  test('full from 80%; the answer is kept for an hour and shared by calls made at once', async () => {
    let share = 0.79;
    const usedShare = mock.method(storage, 'usedShare', async () => share);
    expire();
    assert.deepEqual(await Promise.all([uploadsFull(), uploadsFull()]), [false, false]);
    assert.equal(usedShare.mock.callCount(), 1);
    share = 0.8;
    mock.timers.tick(HOUR - 1);
    assert.equal(await uploadsFull(), false);
    mock.timers.tick(1);
    assert.equal(await uploadsFull(), true);
    clock += HOUR;
  });

  test('a failed check does not block, and is logged', async () => {
    mock.method(storage, 'usedShare', async () => Promise.reject(new Error('no usage')));
    const log = mock.method(console, 'error', () => {});
    expire();
    assert.equal(await uploadsFull(), false);
    assert.equal(log.mock.callCount(), 1);
  });

  test('uploads pause', async () => {
    storage.usedShare = async () => 0.8;
    expire();
    const who = await person();
    const r = await sign(who, 10);
    assert.deepEqual([r.status, r.body.message], [503, 'Uploads are paused for now. Please try again later.']);
    assert.equal(await used(who), 0);
  });

  test('the highest share of the usage report counts, whatever fields it has', () => {
    assert.equal(highestShare({ plan: 'Free', credits: { usage: 20, limit: 25, used_percent: 80 }, storage: { usage: 9e9, credits_usage: 8 }, requests: 5 }), 0.8);
    assert.equal(highestShare({ storage: { usage: 1, limit: 10 }, bandwidth: { usage: 9, limit: 10 }, transformations: { used_percent: 50 }, objects: null }), 0.9);
    assert.equal(highestShare({ storage: { usage: 5, limit: 0 }, credits: { usage: 0, limit: 25 } }), 0);
    for (const odd of [{}, null, undefined, 'x', { storage: { usage: 5 } }]) assert.throws(() => highestShare(odd), /no limits/);
  });
});

