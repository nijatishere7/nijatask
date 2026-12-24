import { afterEach, describe, expect, it, vi } from 'vitest';
import { serviceWorkerReady } from './push';

const worker = (ready: Promise<unknown>) => vi.stubGlobal('navigator', { serviceWorker: { ready } });

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('serviceWorkerReady', () => {
  it('waits for the service worker that the first visit is still installing', async () => {
    const registration = {};
    worker(new Promise((resolve) => setTimeout(() => resolve(registration), 50)));
    expect(await serviceWorkerReady()).toBe(registration);
  });

  it('gives up when there is none', async () => {
    vi.useFakeTimers();
    worker(new Promise(() => {}));
    const answer = serviceWorkerReady();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(await answer).toBeNull();
  });
});
