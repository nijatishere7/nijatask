import mongoose from 'mongoose';
import { env } from '../config/env';
import { listResetTargets, wipeAll } from '../services/reset';
import { seedDemo } from '../services/demo';
import { runCli } from './_cli';

const USAGE = 'npm run seed-demo [-- --confirm <database-name>]';

// Wipes the connected database completely and fills it with the demo data (see services/demo.ts).
// Without --confirm it only shows what would be wiped. To go ahead, type the database name by hand.
runCli(USAGE, { confirm: { type: 'string' } }, async (values) => {
  const db = mongoose.connection.db;
  if (!db) throw new Error('No database connection');

  const targets = await listResetTargets();
  console.log(`\nDatabase: ${db.databaseName} (NODE_ENV=${env.nodeEnv})`);
  console.log('\nDocuments that would be wiped before seeding:');
  for (const { name, count } of targets.collections) console.log(`  ${name}: ${count}`);
  console.log(`  files in the cloud folder: ${targets.files.length}`);

  if (values.confirm === undefined) {
    console.log('\nNothing was changed. This cannot be undone: take a copy first with "npm run backup".');
    console.log(`To wipe and seed: npm run seed-demo -- --confirm ${db.databaseName}\n`);
    return;
  }
  // To avoid wiping the wrong database (e.g. production left in .env), the name must be typed by hand
  if (values.confirm !== db.databaseName) {
    throw new Error(`--confirm "${values.confirm}" does not match the name of the connected database ("${db.databaseName}"). Nothing was changed`);
  }

  await wipeAll(targets);
  await seedDemo();
  console.log('\nDemo data created: demo.mentor@example.com and demo.mentee@example.com (use the login page buttons).\n');
});
