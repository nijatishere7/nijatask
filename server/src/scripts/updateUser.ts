import { updateUser } from '../services/updateUser';
import { requireArg, runCli } from './_cli';

const USAGE = 'npm run update-user -- --email name@example.com [--name "New Name"] [--new-email new@example.com] [--yes]';
const LABELS = { fullName: 'Full name', email: 'Email' };

// Fixes a mistake in the name or email. Sessions stay open. The next Google sign-in puts the Google email back.
runCli(
  USAGE,
  { email: { type: 'string' }, name: { type: 'string' }, 'new-email': { type: 'string' }, yes: { type: 'boolean' } },
  async (values) => {
    const email = requireArg(values, 'email', USAGE);
    const fullName = typeof values.name === 'string' ? values.name : undefined;
    const newEmail = typeof values['new-email'] === 'string' ? values['new-email'] : undefined;
    if (fullName === undefined && newEmail === undefined) throw new Error(`Provide --name or --new-email.\nUsage: ${USAGE}`);

    const changes = await updateUser(email, { fullName, email: newEmail }, !!values.yes);
    if (changes.length === 0) {
      console.log('\nNo changes: the values are already the same.\n');
      return;
    }
    console.log('');
    for (const c of changes) console.log(`${LABELS[c.field]}: ${c.from} → ${c.to}`);
    console.log(values.yes ? '\nSaved.\n' : '\nTo apply, repeat the command with --yes.\n');
  }
);
