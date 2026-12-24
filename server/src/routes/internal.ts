import { Router } from 'express';
import { z } from 'zod';
import { timingSafeEqual } from 'node:crypto';
import { env } from '../config/env';
import { HttpError } from '../utils/http';
import { runDeadlineReminders } from '../services/reminders';
import { storage } from '../services/storage';
import { confirmUpload } from '../services/attachments';
import { findFileProblems, fixFileProblems, removeLeftovers } from '../services/cleanup';
import { resetDemo } from '../services/demo';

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

// Once a day: deletes files in Cloudinary that were never attached (uploaded but the form was never submitted) or are too large,
// frees the space of uploads that never finished, and removes what deleted accounts left behind.
// The Cloudinary Admin API has an hourly limit, so do not call it every 10 minutes like the reminders.
router.post('/cleanup-files', async (req, res) => {
  if (!authorized(req.get('authorization'))) throw new HttpError(404, 'Not found');
  // Before the files, so that the ones attached to a leftover task go too. An error here must not stop the file cleanup.
  let leftoversFailed = 0;
  await removeLeftovers().catch((err) => {
    leftoversFailed = 1;
    console.error('[cleanup] could not remove what deleted accounts left behind:', err);
  });
  const { deleted, failed } = storage.enabled ? await fixFileProblems(await findFileProblems()) : { deleted: 0, failed: 0 };
  res.json({ ok: true, deleted, failed: failed + leftoversFailed });
});

const uploadNoticeSchema = z.object({
  notification_type: z.literal('upload'),
  public_id: z.string(),
  resource_type: z.enum(['image', 'video', 'raw']),
  bytes: z.number().int().min(0),
});

// Cloudinary reports each finished upload here (notification_url in services/storage.ts). app.ts leaves the body as a Buffer.
// Unless Cloudinary signed it, this looks like an unknown route. An error answers 500, and Cloudinary tries again.
router.post('/cloudinary', async (req, res, next) => {
  const body: unknown = req.body;
  if (!storage.enabled || !Buffer.isBuffer(body) || !storage.verifyNotification(body, req.get('x-cld-timestamp'), req.get('x-cld-signature'))) {
    next();
    return;
  }
  const notice = uploadNoticeSchema.safeParse(JSON.parse(body.toString('utf8')));
  if (notice.success) {
    await confirmUpload({ publicId: notice.data.public_id, kind: notice.data.resource_type, bytes: notice.data.bytes });
  }
  res.json({ ok: true });
});

// Once a day (demo mode only): replaces the demo accounts and their data with a fresh seed. Real accounts are not touched.
// 404 when the demo is off.
router.post('/reset-demo', async (req, res) => {
  if (!env.demoMode || !authorized(req.get('authorization'))) throw new HttpError(404, 'Not found');
  await resetDemo();
  res.json({ ok: true });
});

export default router;
