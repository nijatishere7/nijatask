import { Router } from 'express';
import { protect, requirePasswordChanged, requireRole, currentUser, type AuthRequest } from '../middleware/auth';
import { forbidDemo } from '../middleware/demo';
import { approvedMentorId } from '../models/User';
import { closeGroup, createGroup, findMentorByCode, leaveGroup } from '../services/groups';
import { normalizeCode } from '../utils/codes';
import { publicUser } from '../utils/serializers';

const router = Router();

router.use(protect, requirePasswordChanged);

// A solo user creates a group and becomes its mentor
router.post('/', forbidDemo, async (req: AuthRequest, res) => {
  res.json(await publicUser(await createGroup(currentUser(req))));
});

// The mentor closes the group and becomes a solo user again
router.delete('/', forbidDemo, requireRole('mentor'), async (req: AuthRequest, res) => {
  res.json(await publicUser(await closeGroup(currentUser(req))));
});

// A mentee leaves the group or cancels a pending request
router.post('/leave', forbidDemo, async (req: AuthRequest, res) => {
  res.json(await publicUser(await leaveGroup(currentUser(req))));
});

// What an invite link shows before the user decides to join (joining is POST /api/auth/join-mentor)
router.get('/invite/:code', async (req: AuthRequest, res) => {
  const mentor = await findMentorByCode(normalizeCode(String(req.params.code)));
  res.json({ mentorName: mentor.fullName, joined: approvedMentorId(currentUser(req)) === String(mentor._id) });
});

export default router;
