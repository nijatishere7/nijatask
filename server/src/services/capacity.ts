import mongoose from 'mongoose';
import { LIMITS } from '../config/limits';

/** In tests the method is replaced with a fake size */
export const database = {
  /** Bytes the data and indexes take up */
  async size(): Promise<number> {
    const stats = await mongoose.connection.db!.command({ dbStats: 1 });
    return stats.dataSize + stats.indexSize;
  },
};

const KEPT_MS = 10 * 60_000;
let last: { at: number; full: Promise<boolean> } | null = null;

/** Whether the database is too full to take new accounts. A failed check says no: it must not stop sign-ups for everybody. */
export const databaseFull = (): Promise<boolean> => {
  if (!last || Date.now() - last.at >= KEPT_MS) {
    // The promise itself is kept, so calls made before the first answer share one query
    last = {
      at: Date.now(),
      full: database.size().then(
        (bytes) => bytes >= LIMITS.databaseBytes * LIMITS.pauseRatio,
        (err) => {
          console.error('[capacity] the database size could not be read:', err);
          return false;
        }
      ),
    };
  }
  return last.full;
};
