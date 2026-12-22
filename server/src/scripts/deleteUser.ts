import User, { findOneByEmail } from '../models/User';
import Task from '../models/Task';
import TaskProgress from '../models/TaskProgress';
import Notification from '../models/Notification';
import PushSubscription from '../models/PushSubscription';
import { releaseFiles } from '../services/attachments';
import { requireArg, runCli } from './_cli';

const USAGE = 'npm run delete-user -- --email name@example.com [--yes]';

runCli(USAGE, { email: { type: 'string' }, yes: { type: 'boolean' } }, async (values) => {
  const email = requireArg(values, 'email', USAGE).toLowerCase();
  const user = await findOneByEmail(email);
  if (!user) throw new Error(`No user found with email ${email}`);

  if (user.role === 'mentor') {
    const menteeCount = await User.countDocuments({
      role: 'mentee',
      mentorId: user._id,
      mentorLinkStatus: { $in: ['pending', 'approved'] },
    });
    if (menteeCount > 0) {
      throw new Error(
        `This mentor has ${menteeCount} mentee(s). Transfer them first: npm run transfer-mentees -- --from ${email} --to <new mentor>`
      );
    }
  }

  // Data to delete: tasks the user created or was assigned, and the related progress records
  const tasks = await Task.find({
    $or: [{ creatorId: user._id }, { mentorId: user._id }, { assignedToId: user._id }],
  }).select('_id attachments');
  const taskIds = tasks.map((t) => t._id);
  const progressFilter = { $or: [{ taskId: { $in: taskIds } }, { menteeId: user._id }] };

  console.log(`\nUser: ${user.fullName} (${user.email}), role: ${user.role}`);
  console.log(`Tasks to delete: ${taskIds.length}`);

  if (!values.yes) {
    console.log('\nThis cannot be undone. To confirm, repeat the command with --yes.\n');
    return;
  }

  const rows = await TaskProgress.find(progressFilter).select('attachments');
  const files = [...tasks.flatMap((t) => t.attachments), ...rows.flatMap((r) => r.attachments)];
  await TaskProgress.deleteMany(progressFilter);
  await Notification.deleteMany({ $or: [{ userId: user._id }, { taskId: { $in: taskIds } }] });
  await Task.deleteMany({ _id: { $in: taskIds } });
  await PushSubscription.deleteMany({ userId: user._id });
  await user.deleteOne();
  // After the database: a Cloudinary error must not block deleting the user
  await releaseFiles(files);

  console.log('The user and their data were deleted.\n');
});
