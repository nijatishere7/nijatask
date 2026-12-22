/**
 * Google sign-in. The check of the ID token is replaced by a fake: no request ever reaches Google.
 */
import './setupGoogle';
import { after, before, describe, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { OAuth2Client } from 'google-auth-library';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { connectDB, disconnectDB } from '../config/db';
import { env } from '../config/env';
import { runMigrations } from '../config/migrations';
import { createApp } from '../app';
import MentorInvite from '../models/MentorInvite';
import User, { findOneByEmail } from '../models/User';
import { google, type GoogleProfile } from '../services/google';
import { generateCode, hashCode } from '../utils/codes';

let mongo: MongoMemoryServer;
let server: Server;
let base = '';

const realVerify = google.verify;
/** The fake: the credential is the key of a profile registered here, anything else is an invalid token */
const profiles = new Map<string, GoogleProfile>();
const credentialFor = (sub: string, email: string, name = 'Google Person'): string => {
  const credential = `token-${profiles.size}`;
  profiles.set(credential, { sub, email, name });
  return credential;
};

const api = async (method: string, path: string, body?: unknown, token?: string) => {
  const res = await fetch(`${base}/api${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
};

const signIn = (credential: string) => api('POST', '/auth/google', { credential });

const registerMentor = async (email: string) => {
  const code = generateCode('MNT');
  await MentorInvite.create({ codeHash: hashCode(code), label: email, expiresAt: new Date(Date.now() + 3600_000) });
  return api('POST', '/auth/register', { fullName: 'Password Person', email, password: 'Password123!', role: 'mentor', code });
};

before(async () => {
  mongo = await MongoMemoryServer.create();
  await connectDB(mongo.getUri('nijatask_google_test'));
  await Promise.all([User.init(), MentorInvite.init()]);
  google.verify = async (credential) => profiles.get(credential) ?? null;
  server = createApp().listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(async () => {
  server?.close();
  await disconnectDB();
  await mongo?.stop();
});

describe('Google sign-in', () => {
  test('GET /auth/options tells the client what is available', async () => {
    const r = await api('GET', '/auth/options');
    assert.equal(r.status, 200);
    assert.deepEqual(r.body, { demo: false, googleClientId: env.googleClientId, signupOpen: true });
  });

  test('a new user is a mentee without a mentor', async () => {
    const r = await signIn(credentialFor('sub-1', 'New.Person@Example.com', 'New Person'));
    assert.equal(r.status, 201);
    assert.ok(r.body.token);
    assert.equal(r.body.user.fullName, 'New Person');
    assert.equal(r.body.user.email, 'new.person@example.com');
    assert.equal(r.body.user.role, 'mentee');
    assert.equal(r.body.user.mentorLinkStatus, 'none');
    assert.equal(r.body.user.passwordHash, undefined);
    assert.equal((await api('GET', '/auth/me', undefined, r.body.token)).status, 200);
  });

  test('the same Google account signs in to the same user, and the email follows Google', async () => {
    const first = await signIn(credentialFor('sub-2', 'before@example.com'));
    const again = await signIn(credentialFor('sub-2', 'before@example.com'));
    assert.equal(again.status, 200);
    assert.equal(again.body.user.id, first.body.user.id);

    const moved = await signIn(credentialFor('sub-2', 'after@example.com'));
    assert.equal(moved.status, 200);
    assert.equal(moved.body.user.id, first.body.user.id);
    assert.equal(moved.body.user.email, 'after@example.com');
    assert.equal((await User.findById(first.body.user.id))!.email, 'after@example.com');
  });

  test('two Google accounts with the same email are two users', async () => {
    const a = await signIn(credentialFor('sub-3a', 'shared@example.com'));
    const b = await signIn(credentialFor('sub-3b', 'shared@example.com'));
    assert.equal(a.status, 201);
    assert.equal(b.status, 201);
    assert.notEqual(a.body.user.id, b.body.user.id);
  });

  test('two first sign-ins at the same moment make one account', async () => {
    const credential = credentialFor('sub-4', 'twice@example.com');
    const fake = google.verify;
    // Both requests are held until both have arrived, so that they race for the insert
    let waiting = 0;
    let release!: () => void;
    const both = new Promise<void>((resolve) => (release = resolve));
    google.verify = async (c) => {
      if (++waiting === 2) release();
      await both;
      return fake(c);
    };
    try {
      const [a, b] = await Promise.all([signIn(credential), signIn(credential)]);
      assert.deepEqual([a.status, b.status].sort(), [200, 201]);
      assert.equal(a.body.user.id, b.body.user.id);
      assert.equal(await User.countDocuments({ googleId: 'sub-4' }), 1);
    } finally {
      google.verify = fake;
    }
  });

  test('a usable name is made from whatever Google sends', async () => {
    const none = await signIn(credentialFor('sub-5a', 'no.name@example.com', '  '));
    assert.equal(none.body.user.fullName, 'no.name');
    const short = await signIn(credentialFor('sub-5b', 'short@example.com', 'Q'));
    assert.equal(short.status, 201);
    assert.equal(short.body.user.fullName, 'Q');
    const long = await signIn(credentialFor('sub-5c', 'long@example.com', 'n'.repeat(120)));
    assert.equal(long.status, 201);
    assert.equal(long.body.user.fullName, 'n'.repeat(80));
  });

  test('an invalid token answers 401', async () => {
    const r = await signIn('not-a-token');
    assert.equal(r.status, 401);
    assert.equal(r.body.message, 'Google sign-in failed. Try again.');
    assert.equal((await api('POST', '/auth/google', {})).status, 400);
  });

  test('a deactivated account is refused', async () => {
    const credential = credentialFor('sub-6', 'blocked@example.com');
    await signIn(credential);
    await User.updateOne({ googleId: 'sub-6' }, { $set: { deactivatedAt: new Date() } });
    const r = await signIn(credential);
    assert.equal(r.status, 403);
    assert.equal(r.body.message, 'Your account has been deactivated.');
  });

  test('with sign-ups closed, only existing users get in', async () => {
    const existing = credentialFor('sub-7', 'early@example.com');
    await signIn(existing);
    env.signupOpen = false;
    try {
      const late = await signIn(credentialFor('sub-8', 'late@example.com'));
      assert.equal(late.status, 403);
      assert.equal(late.body.code, 'SIGNUP_CLOSED');
      assert.equal(await User.exists({ googleId: 'sub-8' }), null);
      assert.equal((await signIn(existing)).status, 200);
      assert.equal((await api('GET', '/auth/options')).body.signupOpen, false);
    } finally {
      env.signupOpen = true;
    }
  });

  test('without a client ID the route does not exist', async () => {
    google.enabled = false;
    try {
      assert.equal((await signIn(credentialFor('sub-9', 'off@example.com'))).status, 404);
    } finally {
      google.enabled = true;
    }
  });
});

describe('Password accounts next to Google accounts with the same email', () => {
  test('a password login on a Google-only account is the usual 401', async () => {
    await signIn(credentialFor('sub-10', 'google.only@example.com'));
    const r = await api('POST', '/auth/login', { email: 'google.only@example.com', password: 'Password123!' });
    assert.equal(r.status, 401);
    assert.equal(r.body.message, 'Email or password is incorrect');
  });

  test('registration still answers 409 for a taken email, also when two arrive at once', async () => {
    assert.equal((await registerMentor('google.only@example.com')).status, 409);
    const statuses = (await Promise.all([registerMentor('race@example.com'), registerMentor('race@example.com')])).map((r) => r.status);
    assert.deepEqual(statuses.sort(), [201, 409]);
    assert.equal(await User.countDocuments({ email: 'race@example.com' }), 1);
  });

  test('a Google account does not shadow the password account', async () => {
    const google1 = await signIn(credentialFor('sub-11', 'both@example.com'));
    // The Google account comes first: registration is refused, so the password account is added directly
    const registered = await registerMentor('mine@example.com');
    await User.updateOne({ _id: registered.body.user.id }, { $set: { email: 'both@example.com' } });

    const login = await api('POST', '/auth/login', { email: 'both@example.com', password: 'Password123!' });
    assert.equal(login.status, 200);
    assert.equal(login.body.user.id, registered.body.user.id);

    await User.updateOne(
      { _id: registered.body.user.id },
      { $set: { resetCodeHash: hashCode('RST-AAAA-BBBB'), resetCodeExpiresAt: new Date(Date.now() + 60_000) } }
    );
    const reset = await api('POST', '/auth/reset-password', { email: 'both@example.com', code: 'RST-AAAA-BBBB', newPassword: 'NewPassword123!' });
    assert.equal(reset.status, 200);
    assert.equal(reset.body.user.id, registered.body.user.id);
    assert.notEqual(reset.body.user.id, google1.body.user.id);
  });

  test('a Google account cannot change a password it does not have', async () => {
    const r = await signIn(credentialFor('sub-12', 'nopass@example.com'));
    const changed = await api('POST', '/auth/change-password', { currentPassword: 'Password123!', newPassword: 'NewPassword123!' }, r.body.token);
    assert.equal(changed.status, 400);
    assert.equal(changed.body.message, 'Current password is incorrect');
  });

  test('the CLI lookup refuses to guess between accounts', async () => {
    assert.equal((await findOneByEmail('google.only@example.com'))!.googleId, 'sub-10');
    assert.equal(await findOneByEmail('nobody@example.com'), null);
    await assert.rejects(findOneByEmail('shared@example.com'), /More than one account/);
    assert.ok(await findOneByEmail('both@example.com', { passwordHash: { $exists: true } }));
  });
});

describe('the check of the ID token', () => {
  const withPayload = (payload: Record<string, unknown>) =>
    mock.method(OAuth2Client.prototype, 'verifyIdToken', async () => ({ getPayload: () => payload }));

  test('a verified email gives a profile, and the audience is our client ID', async () => {
    const stub = withPayload({ sub: 's', email: 'a@example.com', email_verified: true, name: 'A' });
    assert.deepEqual(await realVerify('t'), { sub: 's', email: 'a@example.com', name: 'A' });
    assert.deepEqual(stub.mock.calls[0].arguments, [{ idToken: 't', audience: env.googleClientId }]);
    stub.mock.restore();
  });

  test('an unverified email is refused', async () => {
    const stub = withPayload({ sub: 's', email: 'a@example.com', email_verified: false });
    assert.equal(await realVerify('t'), null);
    stub.mock.restore();
  });

  test('an invalid token is null, an unreachable Google is a 503 without details', async () => {
    const bad = mock.method(OAuth2Client.prototype, 'verifyIdToken', async () => {
      throw new Error('Wrong number of segments in token: t');
    });
    assert.equal(await realVerify('t'), null);
    bad.mock.restore();

    const down = mock.method(OAuth2Client.prototype, 'verifyIdToken', async () => {
      throw new Error('Failed to retrieve verification certificates: getaddrinfo ENOTFOUND');
    });
    const log = mock.method(console, 'error', () => {});
    await assert.rejects(realVerify('t'), { status: 503, message: 'Google sign-in is unavailable. Try again in a minute.' });
    log.mock.restore();
    down.mock.restore();
  });
});

describe('dropping the old unique email index', () => {
  const emailIndexes = async () => (await User.collection.indexes()).filter((i) => i.key.email);
  const twoWithOneEmail = async () => {
    await User.create({ fullName: 'One', email: 'same@example.com', role: 'mentee', googleId: 'm-1' });
    await User.create({ fullName: 'Two', email: 'same@example.com', role: 'mentee', googleId: 'm-2' });
  };

  test('a database with the old index is migrated, and running again changes nothing', async () => {
    await mongoose.connection.dropDatabase();
    await User.collection.createIndex({ email: 1 }, { unique: true });
    assert.deepEqual((await emailIndexes()).map((i) => i.name), ['email_1']);

    await runMigrations();
    await runMigrations();

    assert.deepEqual((await emailIndexes()).map((i) => i.name), ['email_password_unique']);
    await twoWithOneEmail();
  });

  test('a fresh database ends up with the same indexes', async () => {
    await mongoose.connection.dropDatabase();
    await runMigrations();
    assert.deepEqual((await emailIndexes()).map((i) => i.name), ['email_password_unique']);
    assert.ok((await User.collection.indexes()).some((i) => i.key.googleId && i.unique && i.sparse));
    await twoWithOneEmail();
  });
});
