import { Router } from 'express';
import Notification from '../models/Notification';
import { protect, requirePasswordChanged, currentUser, type AuthRequest } from '../middleware/auth';
import { HttpError, objectId, parse } from '../utils/http';

const router = Router();

router.use(protect, requirePasswordChanged);

// Last 30 notifications and the unread count
router.get('/', async (req: AuthRequest, res) => {
  const user = currentUser(req);
  const [items, unreadCount] = await Promise.all([
    Notification.find({ userId: user._id }).sort({ createdAt: -1 }).limit(30),
    Notification.countDocuments({ userId: user._id, readAt: null }),
  ]);

  res.json({
    unreadCount,
    items: items.map((n) => ({
      id: n._id.toString(),
      type: n.type,
      text: n.text,
      taskId: n.taskId?.toString() ?? null,
      read: !!n.readAt,
      createdAt: n.createdAt,
    })),
  });
});

router.post('/read-all', async (req: AuthRequest, res) => {
  const user = currentUser(req);
  await Notification.updateMany({ userId: user._id, readAt: null }, { $set: { readAt: new Date() } });
  res.json({ ok: true });
});

router.post('/:id/read', async (req: AuthRequest, res) => {
  const user = currentUser(req);
  const result = await Notification.updateOne(
    { _id: parse(objectId, req.params.id), userId: user._id },
    { $set: { readAt: new Date() } }
  );
  if (result.matchedCount === 0) throw new HttpError(404, 'Notification not found');
  res.json({ ok: true });
});

export default router;
