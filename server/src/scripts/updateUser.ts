import { updateUser } from '../services/updateUser';
import { requireArg, requireUser, runCli, USER_OPTIONS } from './_cli';

const USAGE = 'npm run update-user -- (--email name@example.com | --id <userId>) --name "New Name" [--yes]';

// Fixes a mistake in the name. Sessions stay open. The email comes from Google and follows it at every sign-in.
runCli(USAGE, { ...USER_OPTIONS, name: { type: 'string' }, yes: { type: 'boolean' } }, async (values) => {
  const name = requireArg(values, 'name', USAGE);
  const change = await updateUser(await requireUser(values, USAGE), name, !!values.yes);
  if (!change) {
    console.log('\nNo changes: the name is already the same.\n');
    return;
  }
  console.log(`\nFull name: ${change.from} → ${change.to}`);
  console.log(values.yes ? '\nSaved.\n' : '\nTo apply, repeat the command with --yes.\n');
});
