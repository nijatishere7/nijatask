import User, { findOneByEmail } from '../models/User';
import PushSubscription from '../models/PushSubscription';
import { requireArg, runCli } from './_cli';

const USAGE = 'npm run deactivate-user -- --email name@example.com [--undo]';

/** Closes an account without deleting it: login is blocked, task and progress history stay */
runCli(USAGE, { email: { type: 'string' }, undo: { type: 'boolean' } }, async (values) => {
  const email = requireArg(values, 'email', USAGE).toLowerCase();
  const user = await findOneByEmail(email);
  if (!user) throw new Error(`No user found with email ${email}`);

  if (values.undo) {
    if (!user.deactivatedAt) throw new Error('The account is already active');
    user.deactivatedAt = null;
    await user.save();
    const hint = user.role === 'mentee' ? ' The mentee must rejoin a mentor with a group code.' : '';
    console.log(`\n${user.fullName} (${user.email}) account is active again.${hint}\n`);
    return;
  }

  if (user.deactivatedAt) throw new Error('The account is already deactivated');
  if (user.role === 'mentor') {
    const count = await User.countDocuments({ role: 'mentee', mentorId: user._id, mentorLinkStatus: { $in: ['pending', 'approved'] } });
    if (count > 0) {
      throw new Error(
        `The mentor has ${count} mentee(s). Transfer them first: npm run transfer-mentees -- --from ${user.email} --to <new mentor>`
      );
    }
  } else {
    // The mentee leaves the mentor's lists; progress records are not deleted
    user.mentorId = null;
    user.mentorLinkStatus = 'none';
  }
  user.deactivatedAt = new Date();
  // A deactivated account's devices must not receive notifications (they re-subscribe on reactivation)
  await PushSubscription.deleteMany({ userId: user._id });
  user.tokenVersion += 1; // open sessions end immediately
  await user.save();
  console.log(`\n${user.fullName} (${user.email}) account deactivated. To reactivate: npm run deactivate-user -- --email ${user.email} --undo\n`);
});
