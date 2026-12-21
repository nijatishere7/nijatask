/**
 * For trying things out without touching the real database: starts the server with a temporary
 * in-memory MongoDB and prints a few mentor invite codes. All data is lost when the server stops.
 *
 *   npm run dev:memory
 */
import { MongoMemoryServer } from 'mongodb-memory-server';
import { env } from '../config/env';
import { connectDB } from '../config/db';
import { createApp } from '../app';
import MentorInvite from '../models/MentorInvite';
import { generateCode, hashCode } from '../utils/codes';
import { startReminderScheduler } from '../services/reminders';
import { seedDemo } from '../services/demo';

const main = async () => {
  const mongo = await MongoMemoryServer.create();
  // MONGO_URI from .env is NOT used, only the in-memory database
  await connectDB(mongo.getUri('nijatask_demo'));

  const codes: string[] = [];
  for (let i = 1; i <= 3; i++) {
    const code = generateCode('MNT');
    await MentorInvite.create({
      codeHash: hashCode(code),
      label: `Demo mentor ${i}`,
      expiresAt: new Date(Date.now() + 24 * 3600_000),
    });
    codes.push(code);
  }

  if (env.demoMode) await seedDemo();

  createApp().listen(env.port, () => {
    console.log(`\n[DEMO] Server running at http://localhost:${env.port} (temporary in-memory database)`);
    console.log('[DEMO] Mentor invite codes:', codes.join('  '));
    if (env.demoMode) console.log('[DEMO] Demo: use the buttons on the login page');
    console.log('[DEMO] All data is deleted when the server stops.\n');
  });
  startReminderScheduler();

  const stop = async () => {
    await mongo.stop();
    process.exit(0);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
};

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
