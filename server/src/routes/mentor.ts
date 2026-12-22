import { Router } from 'express';
import type { Types } from 'mongoose';
import User, { type MentorLinkStatus } from '../models/User';
import { protect, requireRole, currentUser, type AuthRequest } from '../middleware/auth';
import { HttpError, objectId, parse } from '../utils/http';
import { generateUniqueInviteCode } from '../utils/codes';
import { ensureProgressForNewMentee } from '../services/progress';
import { notify } from '../services/notifications';
import { forbidDemo } from '../middleware/demo';
import { LIMITS } from '../config/limits';

const router = Router();

router.use(protect, requireRole('mentor'));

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
  // shortcut: two approvals at once can pass the limit by a few, which is harmless
  if ((await User.countDocuments({ role: 'mentee', mentorId: mentor._id, mentorLinkStatus: 'approved' })) >= LIMITS.menteesPerGroup) {
    throw new HttpError(400, `A group can have at most ${LIMITS.menteesPerGroup} mentees.`);
  }
  // The pending link is in the filter: if the group was closed or the mentee left meanwhile, nothing is written
  const approved = await User.findOneAndUpdate(
    { _id: mentee._id, role: 'mentee', mentorId: mentor._id, mentorLinkStatus: 'pending' },
    { $set: { mentorLinkStatus: 'approved' } },
    { returnDocument: 'after' }
  );
  if (!approved) throw new HttpError(404, 'Mentee not found');
  // Existing group tasks now apply to the new mentee too (for reminders and the report)
  await ensureProgressForNewMentee(mentor._id, mentee._id);
  await notify([mentee._id], 'join_approved', `${mentor.fullName} approved your join request. Welcome!`, null, { actorId: mentor._id });
  res.json({ id: approved._id.toString(), status: approved.mentorLinkStatus });
});

// Reject a join request
router.post('/mentees/:id/reject', async (req: AuthRequest, res) => {
  const mentor = currentUser(req);
  const mentee = await findMyMentee(mentor._id, parse(objectId, req.params.id), ['pending']);
  mentee.mentorId = null;
  mentee.mentorLinkStatus = 'none';
  await mentee.save();
  await notify([mentee._id], 'join_rejected', `${mentor.fullName} declined your join request. You can apply again with a different group code`, null, { actorId: mentor._id });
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
      : `${mentor.fullName} declined your join request. You can apply again with a different group code`,
    null,
    { actorId: mentor._id }
  );
  res.json({ id: mentee._id.toString(), status: mentee.mentorLinkStatus });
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
