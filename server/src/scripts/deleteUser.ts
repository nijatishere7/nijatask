import User from '../models/User';
import Task from '../models/Task';
import { deleteAccount, ownedTasksFilter } from '../services/accounts';
import { requireUser, runCli, USER_OPTIONS } from './_cli';

const USAGE = 'npm run delete-user -- (--email name@example.com | --id <userId>) [--yes]';

runCli(USAGE, { ...USER_OPTIONS, yes: { type: 'boolean' } }, async (values) => {
  const user = await requireUser(values, USAGE);

  console.log(`\nUser: ${user.fullName} (${user.email}), role: ${user.role}`);
  console.log(`Tasks to delete: ${await Task.countDocuments(ownedTasksFilter(user._id))}`);
  if (user.role === 'mentor') {
    const count = await User.countDocuments({ role: 'mentee', mentorId: user._id, mentorLinkStatus: { $in: ['pending', 'approved'] } });
    console.log(
      `They run a group with ${count} mentee(s): it will be closed and its tasks deleted for everyone. ` +
        'To keep the mentees together, run transfer-mentees first.'
    );
  }

  if (!values.yes) {
    console.log('\nThis cannot be undone. To confirm, repeat the command with --yes.\n');
    return;
  }

  await deleteAccount(user);
  console.log('The user and their data were deleted.\n');
});
