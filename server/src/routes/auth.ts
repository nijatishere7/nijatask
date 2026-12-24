import { Router, type Response } from 'express';
import { z } from 'zod';
import User, { type UserDoc } from '../models/User';
import { google } from '../services/google';
import { protect, signToken, currentUser, type AuthRequest } from '../middleware/auth';
import { HttpError, parse } from '../utils/http';
import { normalizeCode } from '../utils/codes';
import { publicUser } from '../utils/serializers';
import { notify } from '../services/notifications';
import { forbidDemo } from '../middleware/demo';
import { env } from '../config/env';
import { DEMO_EMAILS } from '../services/demo';
import { confirmJoin, findMentorByCode, INVALID_CODE } from '../services/groups';
import { deleteAccount, endSessions } from '../services/accounts';
import PushSubscription from '../models/PushSubscription';
import { LIMITS } from '../config/limits';
import { databaseFull } from '../services/capacity';

const router = Router();

const codeSchema = z
  .string({ message: 'Enter the code' })
  .trim()
  .min(1, { message: 'Enter the code' })
  .max(40, { message: 'Invalid code' })
  .transform(normalizeCode);

export const fullNameSchema = z
  .string({ message: 'Enter your full name' })
  .trim()
  .min(1, { message: 'Enter your full name' })
  .max(80, { message: 'Full name is too long' });

const renameSchema = z.object({ fullName: fullNameSchema });

const deleteSchema = z.object({ confirm: z.literal('DELETE', { message: 'Type DELETE to confirm' }) }, { message: 'Type DELETE to confirm' });

const demoSchema = z.object({ role: z.enum(['mentor', 'mentee'], { message: 'Invalid role' }) });

const googleSchema = z.object({ credential: z.string({ message: 'Google sign-in failed. Try again.' }).min(1).max(5000) });

const joinMentorSchema = z.object({ code: codeSchema });

const authResponse = async (res: Response, user: UserDoc, status = 200) => {
  res.status(status).json({ token: signToken(user), user: await publicUser(user) });
};

// What the login page can offer
router.get('/options', (_req, res) => {
  res.json({ demo: env.demoMode, googleClientId: env.googleClientId, signupOpen: env.signupOpen });
});

/** Cuts a name to the 80 characters the database holds, without cutting an emoji in half */
const cutName = (name: string) => {
  let cut = '';
  for (const { segment } of new Intl.Segmenter().segment(name)) {
    if (cut.length + segment.length > 80) break;
    cut += segment;
  }
  return cut.trim();
};

/** The account of a Google user, made on the first sign-in. The identity is `sub`: an account is never matched by email. */
const findOrCreateGoogleUser = async (sub: string, email: string, name: string) => {
  const existing = await User.findOne({ googleId: sub });
  if (existing) return { user: existing, created: false };
  if (!env.signupOpen) throw new HttpError(403, 'Sign-ups are closed at the moment.', 'SIGNUP_CLOSED');
  if (await databaseFull()) throw new HttpError(503, 'Sign-ups are paused for now. Please try again later.');

  const fullName = cutName(name.trim()) || cutName(email.split('@')[0]);
  try {
    const user = await User.create({ googleId: sub, email, fullName, role: 'mentee' });
    return { user, created: true };
  } catch (err) {
    // A second sign-in at the same moment (two tabs) has just made the account
    const user = (err as { code?: number }).code === 11000 ? await User.findOne({ googleId: sub }) : null;
    if (!user) throw err;
    return { user, created: false };
  }
};

// Sign in (or up) with a Google ID token
router.post('/google', async (req, res) => {
  if (!google.enabled) throw new HttpError(404, 'Route not found');
  const { credential } = parse(googleSchema, req.body);
  const profile = await google.verify(credential);
  if (!profile) throw new HttpError(401, 'Google sign-in failed. Try again.');

  const email = profile.email.trim().toLowerCase();
  const { user, created } = await findOrCreateGoogleUser(profile.sub, email, profile.name);
  if (user.deactivatedAt) throw new HttpError(403, 'Your account has been deactivated.');
  if (user.email !== email) {
    user.email = email;
    await user.save();
  }

  await authResponse(res, user, created ? 201 : 200);
});

// Demo: sign in as the shared demo mentor or mentee (404 when the demo is off, like an unknown route)
router.post('/demo', async (req, res) => {
  if (!env.demoMode) throw new HttpError(404, 'Route not found');
  const { role } = parse(demoSchema, req.body);
  const user = await User.findOne({ email: DEMO_EMAILS[role], isDemo: true, deactivatedAt: null });
  if (!user) throw new HttpError(503, 'The demo is being reset. Try again in a minute.');
  await authResponse(res, user);
});

// Current user
router.get('/me', protect, async (req: AuthRequest, res) => {
  res.json(await publicUser(currentUser(req)));
});

// Edit the name. The email comes from Google.
router.patch('/me', protect, forbidDemo, async (req: AuthRequest, res) => {
  const { fullName } = parse(renameSchema, req.body);
  const user = currentUser(req);
  user.fullName = fullName;
  await user.save();
  res.json(await publicUser(user));
});

// Every token of this account stops working and no device keeps getting its notifications
router.post('/sign-out-all', protect, forbidDemo, async (req: AuthRequest, res) => {
  const { _id } = currentUser(req);
  await endSessions(_id);
  await PushSubscription.deleteMany({ userId: _id });
  res.status(204).end();
});

router.delete('/me', protect, forbidDemo, async (req: AuthRequest, res) => {
  parse(deleteSchema, req.body);
  await deleteAccount(currentUser(req));
  res.status(204).end();
});

// Mentee: request to join via a mentor's group code (including switching to a new mentor)
router.post('/join-mentor', protect, forbidDemo, async (req: AuthRequest, res) => {
  const user = currentUser(req);
  if (user.role !== 'mentee') {
    throw new HttpError(403, 'This action is for mentees only');
  }

  const { code } = parse(joinMentorSchema, req.body);
  const mentor = await findMentorByCode(code);

  if (user.mentorId?.equals(mentor._id) && user.mentorLinkStatus !== 'none') {
    throw new HttpError(400, 'You have already joined this mentor or your request is pending');
  }

  if ((await User.countDocuments({ role: 'mentee', mentorId: mentor._id, mentorLinkStatus: 'pending' })) >= LIMITS.pendingPerGroup) {
    throw new HttpError(400, 'This group has too many pending requests. Try again later.');
  }

  const oldMentorId = user.mentorLinkStatus !== 'none' ? user.mentorId : null;
  // The role is in the filter: the same user may be creating a group at this moment
  const joined = await User.findOneAndUpdate(
    { _id: user._id, role: 'mentee' },
    { $set: { mentorId: mentor._id, mentorLinkStatus: 'pending' } },
    { returnDocument: 'after' }
  );
  if (!joined) throw new HttpError(403, 'This action is for mentees only');
  if (!(await confirmJoin(joined._id, mentor._id, code))) throw new HttpError(400, INVALID_CODE);
  await notify([mentor._id], 'join_request', `${user.fullName} wants to join your group`, null, { actorId: user._id });
  if (oldMentorId && !oldMentorId.equals(mentor._id)) {
    await notify([oldMentorId], 'mentee_left', `${user.fullName} switched to another mentor and left your group`, null, { actorId: user._id });
  }

  res.json(await publicUser(joined));
});

export default router;
