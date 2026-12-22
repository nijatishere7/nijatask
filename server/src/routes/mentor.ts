import { Router } from 'express';
import type { Types } from 'mongoose';
import User, { type MentorLinkStatus } from '../models/User';
import { protect, requirePasswordChanged, requireRole, currentUser, type AuthRequest } from '../middleware/auth';
import { HttpError, objectId, parse } from '../utils/http';
import { generateCode, generateUniqueInviteCode, hashCode, RESET_CODE_TTL_MS } from '../utils/codes';
import { ensureProgressForNewMentee } from '../services/progress';
import { notify } from '../services/notifications';
import { forbidDemo } from '../middleware/demo';

const router = Router();

router.use(protect, requirePasswordChanged, requireRole('mentor'));

const toSummary = (u: { _id: unknown; fullName: string; email: string; updatedAt: Date }) => ({
  id: String(u._id),
  fullName: u.fullName,
  email: u.email,
  since: u.updatedAt,
});

// The mentor's mentees: pending and approved
router.get('/mentees', async (req: AuthRequest, res) => {
  const mentor = currentUser(req);
  const mentees = await User.find({
    role: 'mentee',
    mentorId: mentor._id,
    mentorLinkStatus: { $in: ['pending', 'approved'] },
  })
    .select('fullName email mentorLinkStatus updatedAt')
    .sort({ fullName: 1 });

  res.json({
    pending: mentees.filter((m) => m.mentorLinkStatus === 'pending').map(toSummary),
    approved: mentees.filter((m) => m.mentorLinkStatus === 'approved').map(toSummary),
  });
});

const findMyMentee = async (mentorId: Types.ObjectId, menteeId: string, statuses: MentorLinkStatus[]) => {
  const mentee = await User.findOne({
    _id: menteeId,
    role: 'mentee',
    mentorId,
    mentorLinkStatus: { $in: statuses },
  });
  if (!mentee) throw new HttpError(404, 'Mentee not found');
  return mentee;
};

// Approve a join request
router.post('/mentees/:id/approve', async (req: AuthRequest, res) => {
  const mentor = currentUser(req);
  const mentee = await findMyMentee(mentor._id, parse(objectId, req.params.id), ['pending']);
  // The pending link is in the filter: if the group was closed or the mentee left meanwhile, nothing is written
  const approved = await User.findOneAndUpdate(
    { _id: mentee._id, role: 'mentee', mentorId: mentor._id, mentorLinkStatus: 'pending' },
    { $set: { mentorLinkStatus: 'approved' } },
    { returnDocument: 'after' }
  );
  if (!approved) throw new HttpError(404, 'Mentee not found');
  // Existing group tasks now apply to the new mentee too (for reminders and the report)
  await ensureProgressForNewMentee(mentor._id, mentee._id);
  await notify([mentee._id], 'join_approved', `${mentor.fullName} approved your join request. Welcome!`);
  res.json({ id: approved._id.toString(), status: approved.mentorLinkStatus });
});

// Reject a join request
router.post('/mentees/:id/reject', async (req: AuthRequest, res) => {
  const mentor = currentUser(req);
  const mentee = await findMyMentee(mentor._id, parse(objectId, req.params.id), ['pending']);
  mentee.mentorId = null;
  mentee.mentorLinkStatus = 'none';
  await mentee.save();
  await notify([mentee._id], 'join_rejected', `${mentor.fullName} declined your join request. You can apply again with a different group code`);
  res.json({ id: mentee._id.toString(), status: mentee.mentorLinkStatus });
});

// Remove a mentee from the group (task history is kept, access is simply closed)
router.delete('/mentees/:id', forbidDemo, async (req: AuthRequest, res) => {
  const mentor = currentUser(req);
  const mentee = await findMyMentee(mentor._id, parse(objectId, req.params.id), ['pending', 'approved']);
  const wasApproved = mentee.mentorLinkStatus === 'approved';
  mentee.mentorId = null;
  mentee.mentorLinkStatus = 'none';
  await mentee.save();
  await notify(
    [mentee._id],
    wasApproved ? 'removed_from_group' : 'join_rejected',
    wasApproved
      ? `${mentor.fullName} removed you from the group. You can join another mentor with a new group code`
      : `${mentor.fullName} declined your join request. You can apply again with a different group code`
  );
  res.json({ id: mentee._id.toString(), status: mentee.mentorLinkStatus });
});

// If a mentee forgets their password: a one-time reset code. The mentor hands the code to the mentee in person (there is no email).
// The code is not a password: the mentee sets the new password themselves and the mentor never knows it.
router.post('/mentees/:id/reset-code', forbidDemo, async (req: AuthRequest, res) => {
  const mentor = currentUser(req);
  const mentee = await findMyMentee(mentor._id, parse(objectId, req.params.id), ['approved']);
  if (mentee.deactivatedAt) throw new HttpError(400, 'This account is deactivated');

  const code = generateCode('RST');
  const expiresAt = new Date(Date.now() + RESET_CODE_TTL_MS);
  mentee.resetCodeHash = hashCode(code);
  mentee.resetCodeExpiresAt = expiresAt;
  mentee.resetCodeAttempts = 0;
  await mentee.save();

  // Let the mentee know: if they did not ask for it, they can talk to their mentor
  await notify(
    [mentee._id],
    'password_reset',
    `${mentor.fullName} created a password reset code for you. If you did not ask for it, contact your mentor`
  );
  res.status(201).json({ code, expiresAt });
});

// Renew the group code (the old code becomes invalid immediately, existing mentees are not affected)
router.post('/invite-code/rotate', forbidDemo, async (req: AuthRequest, res) => {
  const mentor = currentUser(req);
  // A missing code means the group is being closed: renewing must not open it again
  const updated = await User.findOneAndUpdate(
    { _id: mentor._id, role: 'mentor', inviteCode: { $exists: true } },
    { $set: { inviteCode: await generateUniqueInviteCode() } },
    { returnDocument: 'after' }
  );
  if (!updated) throw new HttpError(400, 'You do not have a group');
  res.json({ inviteCode: updated.inviteCode });
});

export default router;
