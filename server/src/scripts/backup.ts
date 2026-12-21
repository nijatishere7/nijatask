import { mkdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { exportDatabase } from '../services/backup';
import { runCli } from './_cli';

const USAGE = 'npm run backup [-- --out <folder>]';

// Writes the whole database to a single .json.gz file (Atlas M0 has no automatic backups)
runCli(USAGE, { out: { type: 'string' } }, async (values) => {
  // Default: the home folder, outside the project. If the project sits in a synced folder such as OneDrive, the backup (emails, password hashes) must not end up in the cloud
  const dir = path.resolve(typeof values.out === 'string' ? values.out : path.join(os.homedir(), 'NijaTask-backups'));
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
  const file = path.join(dir, `nijatask-backup-${stamp}.json.gz`);

  const { data, counts } = await exportDatabase();
  await mkdir(dir, { recursive: true });
  await writeFile(file, data);

  console.log('\nCollections:');
  for (const [name, n] of Object.entries(counts)) console.log(`  ${name}: ${n}`);
  console.log(`\nWritten: ${file} (${(data.length / 1024).toFixed(1)} KB)\n`);
  if (/onedrive|dropbox|google ?drive|icloud/i.test(dir)) {
    console.log('WARNING: the folder is cloud-synced. The file contains all user data unencrypted.\n');
  }
});
