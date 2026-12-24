import { describe, expect, it, vi } from 'vitest';
import { PermissionRefused, canReuse, isPermissionRefused, withPermission, type Permission } from './uploadPermission';

const MIN = 60_000;
const NOW = 1_800_000_000_000;

describe('canReuse', () => {
  it('reuses a permission for 40 minutes, well before its hour is over', () => {
    expect(canReuse({ askedAt: NOW }, NOW)).toBe(true);
    expect(canReuse({ askedAt: NOW - 40 * MIN + 1 }, NOW)).toBe(true);
    expect(canReuse({ askedAt: NOW - 40 * MIN }, NOW)).toBe(false);
  });

  it('needs a permission, and a clock that was not set back', () => {
    expect(canReuse(undefined, NOW)).toBe(false);
    expect(canReuse({ askedAt: NOW + 1 }, NOW)).toBe(false);
  });
});

describe('isPermissionRefused', () => {
  const answer = (message: string) => JSON.stringify({ error: { message } });

  it('spots a refused signature and an expired one', () => {
    expect(isPermissionRefused(401, answer('Invalid Signature abc. String to sign - ...'))).toBe(true);
    expect(isPermissionRefused(403, '')).toBe(true);
    expect(isPermissionRefused(400, answer('Stale request - reported time is ... which is more than 1 hour ago'))).toBe(true);
  });

  it('leaves a refused file and a broken service alone', () => {
    expect(isPermissionRefused(400, answer('Image file format gif not allowed'))).toBe(false);
    expect(isPermissionRefused(500, 'Stale')).toBe(false);
    expect(isPermissionRefused(502, '<html>')).toBe(false);
  });
});

describe('withPermission', () => {
  const setup = (kept?: Permission & { id: number }) => {
    const file = {};
    const store = new WeakMap<object, Permission & { id: number }>();
    if (kept) store.set(file, kept);
    let id = 100;
    const ask = vi.fn(async () => ({ id: ++id, askedAt: Date.now() }));
    return { file, store, ask };
  };
  const lost = new Error('connection lost');
  const refused = new PermissionRefused('refused');

  it('a retry after a lost connection sends the file with the same permission', async () => {
    const { file, store, ask } = setup();
    const send = vi.fn().mockRejectedValueOnce(lost).mockResolvedValueOnce(undefined);
    await expect(withPermission(store, file, ask, send)).rejects.toBe(lost);
    expect(await withPermission(store, file, ask, send)).toMatchObject({ id: 101 });
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it('another file, or an old permission, asks for a new one', async () => {
    const { file, store, ask } = setup({ id: 1, askedAt: Date.now() - 41 * MIN });
    const send = vi.fn().mockResolvedValue(undefined);
    expect(await withPermission(store, file, ask, send)).toMatchObject({ id: 101 });
    expect(await withPermission(store, {}, ask, send)).toMatchObject({ id: 102 });
  });

  it('if a kept permission is refused, it asks for a new one once', async () => {
    const { file, store, ask } = setup({ id: 1, askedAt: Date.now() });
    const send = vi.fn().mockRejectedValueOnce(refused).mockResolvedValueOnce(undefined);
    expect(await withPermission(store, file, ask, send)).toMatchObject({ id: 101 });
    expect(send).toHaveBeenCalledTimes(2);

    const again = setup({ id: 1, askedAt: Date.now() });
    const always = vi.fn().mockRejectedValue(refused);
    await expect(withPermission(again.store, again.file, again.ask, always)).rejects.toBe(refused);
    expect(always).toHaveBeenCalledTimes(2);
    expect(again.ask).toHaveBeenCalledTimes(1);
    expect(again.store.has(again.file)).toBe(false);
  });

  it('a new permission that is refused is not tried again, nor kept: another one would be refused too', async () => {
    const { file, store, ask } = setup();
    const send = vi.fn().mockRejectedValue(refused);
    await expect(withPermission(store, file, ask, send)).rejects.toBe(refused);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(store.has(file)).toBe(false);
  });

  it('nothing is kept when no permission was given', async () => {
    const { file, store } = setup();
    const send = vi.fn();
    await expect(withPermission(store, file, async () => Promise.reject(lost), send)).rejects.toBe(lost);
    expect(send).not.toHaveBeenCalled();
    expect(store.has(file)).toBe(false);
  });
});
