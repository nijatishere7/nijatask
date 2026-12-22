import mongoose from 'mongoose';
import { LIMITS } from '../config/limits';
import { storage } from './storage';

/** In tests the method is replaced with a fake size */
export const database = {
  /** Bytes the data and indexes take up */
  async size(): Promise<number> {
    const stats = await mongoose.connection.db!.command({ dbStats: 1 });
    return stats.dataSize + stats.indexSize;
  },
};

/** Keeps the answer of a check for a while. A failed check says no: it must not stop everybody. */
const cached = (keptMs: number, check: () => Promise<boolean>, failure: string) => {
  let last: { at: number; full: Promise<boolean> } | null = null;
  return (): Promise<boolean> => {
    if (!last || Date.now() - last.at >= keptMs) {
      // The promise itself is kept, so calls made before the first answer share one query
      last = {
        at: Date.now(),
        full: check().catch((err) => {
          console.error(`[capacity] ${failure}:`, err);
          return false;
        }),
      };
    }
    return last.full;
  };
};

/** Whether the database is too full to take new accounts */
export const databaseFull = cached(
  10 * 60_000,
  async () => (await database.size()) >= LIMITS.databaseBytes * LIMITS.pauseRatio,
  'the database size could not be read'
);

/** Whether the file storage allowance, shared by all users, is too used up to take new files */
export const uploadsFull = cached(
  60 * 60_000,
  async () => (await storage.usedShare()) >= LIMITS.pauseRatio,
  'the file storage usage could not be read'
);
