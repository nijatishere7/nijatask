import { Router } from 'express';
import { timingSafeEqual } from 'node:crypto';
import { env } from '../config/env';
import { HttpError } from '../utils/http';
import { runDeadlineReminders } from '../services/reminders';
import { storage } from '../services/storage';
import { deleteFiles, findOrphanFiles } from '../services/cleanup';
import mongoose from 'mongoose';
import { isDemoDatabaseName, resetDemo } from '../services/demo';

/**
 * For the external scheduler: a free Render server sleeps when idle and its internal timer does not run.
 * cron-job.org calls this address every 10 minutes: the server wakes up and reminders are checked.
 * Repeated calls are harmless: each reminder is marked atomically, so none is sent twice.
 */
const router = Router();

const authorized = (header: string | undefined): boolean => {
  const secret = env.cronSecret;
  const given = header?.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!secret || !given || given.length !== secret.length) return false;
  return timingSafeEqual(Buffer.from(given), Buffer.from(secret));
};

router.post('/reminders', async (req, res) => {
  // If the key is not configured or is wrong: do not reveal that the endpoint exists
  if (!authorized(req.get('authorization'))) throw new HttpError(404, 'Not found');
  const sent = await runDeadlineReminders();
  res.json({ ok: true, sent });
});

// Once a day: deletes files in Cloudinary that were never attached (uploaded but the form was never submitted).
// The Cloudinary Admin API has an hourly limit, so do not call it every 10 minutes like the reminders.
router.post('/cleanup-files', async (req, res) => {
  if (!authorized(req.get('authorization'))) throw new HttpError(404, 'Not found');
  if (!storage.enabled) {
    res.json({ ok: true, deleted: 0, failed: 0 });
    return;
  }
  res.json({ ok: true, ...(await deleteFiles(await findOrphanFiles())) });
});

// Once a day (demo deployment only): wipes everything visitors did and seeds the demo data again.
// 404 when the demo is off, so a real deployment can never be wiped through this address.
router.post('/reset-demo', async (req, res) => {
  if (!env.demoMode || !authorized(req.get('authorization'))) throw new HttpError(404, 'Not found');
  if (!isDemoDatabaseName(mongoose.connection.db?.databaseName)) {
    throw new HttpError(409, 'Refusing to reset: database name must start with "nijatask"');
  }
  await resetDemo();
  res.json({ ok: true });
});

export default router;
