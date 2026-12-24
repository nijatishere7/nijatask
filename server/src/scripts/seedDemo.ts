import mongoose from 'mongoose';
import { env } from '../config/env';
import User from '../models/User';
import { resetDemo } from '../services/demo';
import { runCli } from './_cli';

const USAGE = 'npm run seed-demo [-- --confirm <database-name>]';

// Replaces the demo accounts and their data with a fresh seed; real accounts are not touched (see services/demo.ts).
// Without --confirm it only shows what would be replaced. To go ahead, type the database name by hand.
runCli(USAGE, { confirm: { type: 'string' } }, async (values) => {
  const db = mongoose.connection.db;
  if (!db) throw new Error('No database connection');

  console.log(`\nDatabase: ${db.databaseName} (NODE_ENV=${env.nodeEnv})`);
  console.log(`Demo accounts that would be replaced, with their tasks and files: ${await User.countDocuments({ isDemo: true })}`);
  console.log('Real accounts and their data are not touched.');

  if (values.confirm === undefined) {
    console.log('\nNothing was changed.');
    console.log(`To reset the demo: npm run seed-demo -- --confirm ${db.databaseName}\n`);
    return;
  }
  // To avoid seeding the wrong database (e.g. another one left in .env), the name must be typed by hand
  if (values.confirm !== db.databaseName) {
    throw new Error(`--confirm "${values.confirm}" does not match the name of the connected database ("${db.databaseName}"). Nothing was changed`);
  }

  await resetDemo();
  console.log('\nDemo data created: demo.mentor@example.com and demo.mentee@example.com (use the login page buttons).\n');
});
