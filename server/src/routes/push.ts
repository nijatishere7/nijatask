import { Router } from 'express';
import { z } from 'zod';
import { protect, requirePasswordChanged, currentUser, type AuthRequest } from '../middleware/auth';
import { HttpError, parse } from '../utils/http';
import PushSubscription from '../models/PushSubscription';
import { isPushEndpoint, pusher } from '../services/push';
import { forbidDemo } from '../middleware/demo';

const router = Router();
router.use(protect, requirePasswordChanged);

/** Maximum number of devices per user (older ones are removed) */
const MAX_DEVICES = 10;

const endpointSchema = z
  .string({ message: 'Subscription endpoint is missing' })
  .max(1000)
  .refine(isPushEndpoint, { message: 'Subscription endpoint is not accepted' });

const subscribeSchema = z.object({
  endpoint: endpointSchema,
  keys: z.object(
    { p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(100) },
    { message: 'Subscription keys are missing' }
  ),
});

router.get('/config', (_req, res) => {
  res.json({ enabled: pusher.enabled, publicKey: pusher.publicKey });
});

// Register this device for notifications. If another account was registered in the same browser, the subscription moves to the current user.
// Not for shared demo accounts: a visitor's device would receive every later visitor's comments and submissions
router.post('/subscriptions', forbidDemo, async (req: AuthRequest, res) => {
  const user = currentUser(req);
  if (!pusher.enabled) throw new HttpError(503, 'Notifications are not enabled yet');
  const { endpoint, keys } = parse(subscribeSchema, req.body);

  await PushSubscription.updateOne({ endpoint }, { $set: { userId: user._id, keys } }, { upsert: true });
  const extra = await PushSubscription.find({ userId: user._id }).sort({ updatedAt: -1 }).skip(MAX_DEVICES).select('_id');
  if (extra.length) await PushSubscription.deleteMany({ _id: { $in: extra.map((e) => e._id) } });

  res.status(201).json({ ok: true });
});

router.delete('/subscriptions', async (req: AuthRequest, res) => {
  const user = currentUser(req);
  const { endpoint } = parse(z.object({ endpoint: z.string().max(1000) }), req.body);
  await PushSubscription.deleteOne({ endpoint, userId: user._id });
  res.json({ ok: true });
});

export default router;
