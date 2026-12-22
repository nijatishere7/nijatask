import User, { findOneByEmail, type UserDoc } from '../models/User';
import { ensureProgressForNewMentee } from '../services/progress';
import { requireArg, runCli } from './_cli';

const USAGE =
  'npm run transfer-mentees -- --from old-mentor@example.com --to new-mentor@example.com   |   ' +
  'npm run transfer-mentees -- --mentee mentee@example.com --to new-mentor@example.com';

/** Demo data is wiped by the daily reset and is visible to every visitor: it never mixes with real accounts */
const refuseDemo = (user: UserDoc) => {
  if (user.isDemo) throw new Error(`${user.email} is a demo account; demo accounts cannot be transferred`);
};

runCli(USAGE, { from: { type: 'string' }, to: { type: 'string' }, mentee: { type: 'string' } }, async (values) => {
  const toEmail = requireArg(values, 'to', USAGE).toLowerCase();
  const to = await findOneByEmail(toEmail, { role: 'mentor', deactivatedAt: null });
  if (!to) throw new Error(`No active mentor found with email ${toEmail}`);
  refuseDemo(to);

  // Transfer a single mentee
  if (typeof values.mentee === 'string') {
    const email = requireArg(values, 'mentee', USAGE).toLowerCase();
    const mentee = await findOneByEmail(email, { role: 'mentee' });
    if (!mentee) throw new Error(`No mentee found with email ${email}`);
    refuseDemo(mentee);
    if (mentee.mentorId?.equals(to._id)) throw new Error('The mentee is already in this mentor\'s group');
    // A mentee without a mentor is added as approved right away; a pending one stays pending
    const status = mentee.mentorLinkStatus === 'pending' ? 'pending' : 'approved';
    mentee.mentorId = to._id;
    mentee.mentorLinkStatus = status;
    await mentee.save();
    if (status === 'approved') await ensureProgressForNewMentee(to._id, mentee._id);
    console.log(`\n${mentee.fullName} transferred to mentor ${to.fullName} (${status === 'approved' ? 'approved' : 'waiting for approval'}).\n`);
    return;
  }

  const fromEmail = requireArg(values, 'from', USAGE).toLowerCase();
  const from = await findOneByEmail(fromEmail, { role: 'mentor' });
  if (!from) throw new Error(`No mentor found with email ${fromEmail}`);
  refuseDemo(from);
  if (from._id.equals(to._id)) throw new Error('The two mentors must be different');

  // Approved mentees stay approved, pending ones stay pending
  const approved = await User.find({ role: 'mentee', mentorId: from._id, mentorLinkStatus: 'approved' }).select('_id');
  const res = await User.updateMany(
    { role: 'mentee', mentorId: from._id, mentorLinkStatus: { $in: ['pending', 'approved'] } },
    { $set: { mentorId: to._id } }
  );
  // The new mentor's existing group tasks also apply to the transferred approved mentees (for reminders)
  for (const m of approved) {
    await ensureProgressForNewMentee(to._id, m._id);
  }

  console.log(`\n${res.modifiedCount} mentee(s) transferred from ${from.fullName} to mentor ${to.fullName}.`);
  console.log('Note: tasks assigned by the old mentor are not transferred; the new mentor assigns new tasks.\n');
});
