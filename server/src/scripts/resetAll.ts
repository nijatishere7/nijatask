import mongoose from 'mongoose';
import { env } from '../config/env';
import { storage } from '../services/storage';
import { listResetTargets, wipeAll, FILE_KINDS } from '../services/reset';
import { FOLDER } from '../services/attachments';
import { runCli } from './_cli';

const USAGE = 'npm run reset-all [-- --confirm <database-name>]';

/** Address without credentials: only the host and database name are shown */
const target = (dbName: string): string => {
  try {
    const u = new URL(env.mongoUri);
    return `${u.protocol}//${u.host}/${dbName}`;
  } catch {
    return `(address could not be parsed)/${dbName}`;
  }
};

// Resets everything: the documents of every collection and the files in the nijatask/ Cloudinary folder.
// Without --confirm it only shows what would be deleted. To delete, type the database name by hand.
runCli(USAGE, { confirm: { type: 'string' } }, async (values) => {
  const db = mongoose.connection.db;
  if (!db) throw new Error('No database connection');

  const targets = await listResetTargets();
  const { collections, files } = targets;

  console.log(`\nDatabase: ${target(db.databaseName)}`);
  console.log(`Environment: NODE_ENV=${env.nodeEnv}`);
  console.log('\nDocuments to delete:');
  for (const { name, count } of collections) console.log(`  ${name}: ${count}`);
  console.log(`  total: ${collections.reduce((a, c) => a + c.count, 0)}`);

  console.log(
    storage.enabled
      ? `\nCloudinary (${FOLDER}/ folder): ${files.length} file(s)` +
          FILE_KINDS.map((k) => ` · ${k}: ${files.filter((f) => f.kind === k).length}`).join('')
      : '\nCloudinary settings are missing: files will not be touched'
  );

  if (values.confirm === undefined) {
    console.log('\nNothing was deleted. This cannot be undone: take a copy first with "npm run backup".');
    console.log(`To delete: npm run reset-all -- --confirm ${db.databaseName}\n`);
    return;
  }
  // To avoid wiping the wrong database (e.g. production left in .env), the name must be typed by hand
  if (values.confirm !== db.databaseName) {
    throw new Error(`--confirm "${values.confirm}" does not match the name of the connected database ("${db.databaseName}"). Nothing was deleted`);
  }

  // Files first: if interrupted, the database is still intact and the script can be run again
  await wipeAll(targets);
  console.log(`Database: ${collections.length} collection(s) emptied (indexes kept).`);
  console.log('\nNext: create a mentor invite: npm run mentor-invite -- --name "Full Name"\n');
});
