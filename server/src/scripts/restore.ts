import { readFile } from 'node:fs/promises';
import { env } from '../config/env';
import { importDatabase, readBackup } from '../services/backup';
import { requireArg, runCli } from './_cli';

const USAGE = 'npm run restore -- --file <path> [--yes]';

const targetHost = (): string => {
  try {
    return new URL(env.mongoUri).host;
  } catch {
    return '(unknown)';
  }
};

// Restores a backup into the database. Without --yes it only shows what would happen.
runCli(USAGE, { file: { type: 'string' }, yes: { type: 'boolean' } }, async (values) => {
  const data = await readFile(requireArg(values, 'file', USAGE));
  const { meta } = readBackup(data);

  console.log(`\nBackup date: ${meta.createdAt}`);
  console.log(`Target database: ${targetHost()}`);
  for (const [name, n] of Object.entries(meta.counts)) console.log(`  ${name}: ${n}`);

  if (!values.yes) {
    console.log('\nWarning: the current contents of these collections will be deleted and replaced with the file\'s. This cannot be undone.');
    console.log('Save the current state first with "npm run backup", then repeat the command with --yes.\n');
    return;
  }

  const counts = await importDatabase(data);
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  console.log(`\nRestored: ${Object.keys(counts).length} collection(s), ${total} document(s).\n`);
});
