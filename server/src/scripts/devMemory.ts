/**
 * For trying things out without touching the real database: starts the server with a temporary
 * in-memory MongoDB and prints a few mentor invite codes, plus session tokens for a solo user, a mentor and
 * a mentee (there is no other way to be a Google user here). All data is lost when the server stops.
 *
 *   npm run dev:memory
 */
import { MongoMemoryServer } from 'mongodb-memory-server';
import { env } from '../config/env';
import { connectDB } from '../config/db';
import { createApp } from '../app';
import { signToken } from '../middleware/auth';
import MentorInvite from '../models/MentorInvite';
import User from '../models/User';
import { generateCode, generateUniqueInviteCode, hashCode } from '../utils/codes';
import { startReminderScheduler } from '../services/reminders';
import { seedDemo } from '../services/demo';

/** Must match TOKEN_KEY in client/src/services/api.ts */
const TOKEN_KEY = 'nijatask_token';

/** Users like the ones Google sign-in makes: one alone, and a mentor with an approved mentee */
const createTestUsers = async () => {
  const solo = await User.create({ fullName: 'Solo User', email: 'solo@example.com', googleId: 'dev-solo', role: 'mentee' });
  const mentor = await User.create({
    fullName: 'Test Mentor',
    email: 'mentor@example.com',
    googleId: 'dev-mentor',
    role: 'mentor',
    inviteCode: await generateUniqueInviteCode(),
  });
  const mentee = await User.create({
    fullName: 'Test Mentee',
    email: 'mentee@example.com',
    googleId: 'dev-mentee',
    role: 'mentee',
    mentorId: mentor._id,
    mentorLinkStatus: 'approved',
  });
  return { solo, mentor, mentee };
};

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

  const testUsers = await createTestUsers();
  if (env.demoMode) await seedDemo();

  createApp().listen(env.port, () => {
    console.log(`\n[DEMO] Server running at http://localhost:${env.port} (temporary in-memory database)`);
    console.log('[DEMO] Mentor invite codes:', codes.join('  '));
    console.log(`[DEMO] Session tokens: in the browser console run localStorage.setItem('${TOKEN_KEY}', '<token>'), then reload the page`);
    for (const [name, user] of Object.entries(testUsers)) console.log(`[DEMO]   ${name}: ${signToken(user)}`);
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
