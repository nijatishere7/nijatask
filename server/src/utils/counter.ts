import { MemoryStore, type Options } from 'express-rate-limit';

/**
 * Counts something per key for a time, for what express-rate-limit cannot count by itself (it only counts requests as they arrive).
 * shortcut: like all limits it lives in process memory, move to a shared store when running several server instances
 */
export const counter = (windowMs: number): MemoryStore => {
  const store = new MemoryStore();
  store.init({ windowMs } as Options);
  return store;
};
