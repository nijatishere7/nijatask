/**
 * Whom the general API limit counts: signed-in requests per user and address, everything else per address.
 */
import './setup';
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import type { Request } from 'express';
import jwt from 'jsonwebtoken';
import { apiLimitKey, createApp } from '../app';
import { env } from '../config/env';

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
    // The limiters are off in tests: on for this one only
    const flags = env as { isTest: boolean };
    flags.isTest = false;
    const server = createApp().listen(0);
    t.after(() => {
      flags.isTest = true;
      server.close();
    });

    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/health`;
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
});
