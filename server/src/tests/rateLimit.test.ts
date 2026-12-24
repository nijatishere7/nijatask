/**
 * Whom the request limits count: signed-in requests per user and address, everything else per address. No database here.
 */
import './setup';
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { Request } from 'express';
import jwt from 'jsonwebtoken';
import { Types } from 'mongoose';
import { apiLimitKey } from '../app';
import { env } from '../config/env';
import { signToken } from '../middleware/auth';
import User from '../models/User';
import { startWithLimits } from './helpers';

const sign = (sub: string, options: jwt.SignOptions = {}) => jwt.sign({ tv: 0 }, env.jwtSecret, { subject: sub, expiresIn: '1h', ...options });
const key = (ip: string, token?: string) =>
  apiLimitKey({ ip, headers: token ? { authorization: `Bearer ${token}` } : {} } as Request);

const IP = '203.0.113.5';

describe('the key of the API limit', () => {
  test('without a token it is the address', () => {
    assert.equal(key(IP), IP);
  });

  test('two users behind one address are counted apart', () => {
    assert.notEqual(key(IP, sign('user-a')), key(IP));
    assert.notEqual(key(IP, sign('user-a')), key(IP, sign('user-b')));
    // A renewed token is the same user
    assert.equal(key(IP, sign('user-a')), key(IP, sign('user-a', { expiresIn: '2h' })));
  });

  test('one account shared by visitors (demo) is counted per address', () => {
    const token = sign('demo');
    assert.notEqual(key(IP, token), key('198.51.100.7', token));
  });

  test('a tampered, foreign, unsigned or expired token counts as none', () => {
    const [header, , signature] = sign('user-a').split('.');
    const otherPayload = sign('user-b').split('.')[1];
    for (const token of [
      `${header}.${otherPayload}.${signature}`,
      jwt.sign({ tv: 0 }, 'another-secret-'.padEnd(48, 'z'), { subject: 'user-a' }),
      jwt.sign({ tv: 0, sub: 'user-a' }, null, { algorithm: 'none' }),
      sign('user-a', { expiresIn: -10 }),
      'invented',
    ]) {
      assert.equal(key(IP, token), IP, token);
    }
  });

  test('IPv6 addresses of one subnet share a key', () => {
    assert.equal(key('2001:db8:1:100::1'), key('2001:db8:1:100::2'));
  });

  test('the limiter counts with it', async (t) => {
    const url = `${startWithLimits(t)}/health`;
    const left = async (token?: string) => {
      const res = await fetch(url, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
      return Number(res.headers.get('ratelimit')?.match(/r=(\d+)/)?.[1]);
    };
    const a = sign('user-a');
    assert.equal(await left(a), 599);
    assert.equal(await left(a), 598);
    assert.equal(await left(sign('user-b')), 599);
    assert.equal(await left(), 599);
    assert.equal(await left('invented'), 598);
  });

  test('one address gets 6000 requests in all, however many accounts it uses', async (t) => {
    const url = `${startWithLimits(t)}/health`;
    const statuses = new Map<number, number>();
    const send = async (user: number) => {
      const res = await fetch(url, { headers: { Authorization: `Bearer ${tokens[user]}` } });
      const body = await res.json();
      statuses.set(res.status, (statuses.get(res.status) ?? 0) + 1);
      return body;
    };
    const tokens = Array.from({ length: 11 }, (_, i) => sign(`user-${i}`));
    for (let i = 0; i < 6000; i += 50) await Promise.all(Array.from({ length: 50 }, () => send(Math.floor(i / 600))));
    // Without a database connection the health check answers 503: every request was let through
    assert.deepEqual([...statuses], [[503, 6000]]);
    assert.deepEqual(await send(10), { message: 'Too many requests from this network. Try again in a little while.' });
    assert.equal(statuses.get(429), 1);
  });
});

describe('the limit of changes', () => {
  const TOO_OFTEN = "You're doing that too often. Try again in a few minutes.";
  const session = (isDemo = false) => signToken(new User({ fullName: 'A', email: 'a@example.com', role: 'mentee', isDemo, _id: new Types.ObjectId() }));
  /** No such route, so nothing but the limit answers before the 404 */
  const send = async (base: string, token: string | undefined, { method = 'POST', path = '/nothing-here', times = 1 } = {}) => {
    const statuses = new Set<number>();
    let body: unknown;
    for (let i = 0; i < times; i++) {
      const res = await fetch(base + path, { method, headers: token ? { Authorization: `Bearer ${token}` } : {} });
      statuses.add(res.status);
      body = method === 'HEAD' || res.status === 204 ? null : await res.json();
    }
    return { statuses: [...statuses], body };
  };

  test('200 for a user, whatever the method; reading goes on, and nobody else is affected', async (t) => {
    const base = startWithLimits(t);
    const token = session();
    for (const method of ['POST', 'PATCH', 'PUT', 'DELETE']) {
      assert.deepEqual((await send(base, token, { method, times: 50 })).statuses, [404], method);
    }
    assert.deepEqual(await send(base, token, { method: 'DELETE' }), { statuses: [429], body: { message: TOO_OFTEN } });
    for (const [method, status] of [['GET', 200], ['HEAD', 200], ['OPTIONS', 204]] as const) {
      assert.deepEqual((await send(base, token, { method, path: '/auth/options' })).statuses, [status], method);
    }
    assert.deepEqual((await send(base, session())).statuses, [404]);
    assert.deepEqual((await send(base, undefined)).statuses, [404]);
  });

  test('60 for a demo account', async (t) => {
    const base = startWithLimits(t);
    const token = session(true);
    assert.deepEqual((await send(base, token, { times: 60 })).statuses, [404]);
    assert.deepEqual(await send(base, token), { statuses: [429], body: { message: TOO_OFTEN } });
  });

  test('sign-in, internal jobs and browser error reports are not counted', async (t) => {
    const base = startWithLimits(t);
    const token = session(true);
    await send(base, token, { times: 60 });
    // 404: neither Google nor the demo is set up here
    for (const path of ['/auth/google', '/auth/demo']) assert.deepEqual((await send(base, token, { path })).statuses, [404], path);
    assert.deepEqual((await send(base, token, { path: '/client-errors' })).statuses, [400]);
    assert.deepEqual((await send(base, env.cronSecret!, { path: '/internal/nothing', times: 210 })).statuses, [404]);
  });
});
