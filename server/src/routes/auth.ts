import { Router, type Response } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import User, { type UserDoc } from '../models/User';
import { google } from '../services/google';
import MentorInvite from '../models/MentorInvite';
import { protect, signToken, currentUser, type AuthRequest } from '../middleware/auth';
import { HttpError, parse } from '../utils/http';
import { timingSafeEqual } from 'node:crypto';
import {
  generateUniqueInviteCode,
  hashCode,
  normalizeCode,
  RESET_CODE_MAX_ATTEMPTS,
} from '../utils/codes';
import { publicUser } from '../utils/serializers';
import { notify } from '../services/notifications';
import { forbidDemo } from '../middleware/demo';
import { env } from '../config/env';
import { DEMO_EMAILS } from '../services/demo';
import { confirmJoin, findMentorByCode, INVALID_CODE } from '../services/groups';

const router = Router();

const BCRYPT_ROUNDS = 12;
// bcrypt comparison also runs when the user is not found, so response time does not reveal whether the email exists
const DUMMY_HASH = bcrypt.hashSync('nijatask-timing-dummy', BCRYPT_ROUNDS);

export const emailSchema = z
  .string({ message: 'Enter your email' })
  .trim()
  .toLowerCase()
  .pipe(z.email({ message: 'Email address is not valid' }))
  .refine((v) => v.length <= 254, { message: 'Email address is too long' });

const passwordSchema = z
  .string({ message: 'Enter your password' })
  .min(8, { message: 'Password must be at least 8 characters' })
  .max(128, { message: 'Password can be at most 128 characters' });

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

const registerSchema = z.object({
  fullName: fullNameSchema,
  email: emailSchema,
  password: passwordSchema,
  role: z.enum(['mentor', 'mentee'], { message: 'Invalid role' }),
  // For mentors: the one-time invite code from the coordinator (MNT-...)
  // For mentees: the mentor's group code (GRP-...)
  code: codeSchema,
});

const loginSchema = z.object({
  email: z.string({ message: 'Enter your email' }).trim().toLowerCase().max(254),
  password: z.string({ message: 'Enter your password' }).max(128),
});

const changePasswordSchema = z.object({
  currentPassword: z.string({ message: 'Enter your current password' }).max(128),
  newPassword: passwordSchema,
});

const demoSchema = z.object({ role: z.enum(['mentor', 'mentee'], { message: 'Invalid role' }) });

const googleSchema = z.object({ credential: z.string({ message: 'Google sign-in failed. Try again.' }).min(1).max(5000) });

const joinMentorSchema = z.object({ code: codeSchema });

const resetPasswordSchema = z.object({
  email: z.string({ message: 'Enter your email' }).trim().toLowerCase().max(254),
  code: codeSchema,
  newPassword: passwordSchema,
});

/** The same response in every failure case: it must not reveal whether the email is registered */
const INVALID_RESET = 'Email or code is invalid, or the code has expired. Ask your mentor for a new code';

const sameHash = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** Password sign-in and reset look only here: a Google account with the same email never gets in the way */
const findPasswordUser = (email: string) => User.findOne({ email, passwordHash: { $exists: true } });

const authResponse = async (res: Response, user: UserDoc, status = 200) => {
  res.status(status).json({ token: signToken(user), user: await publicUser(user) });
};

// Registration
router.post('/register', async (req, res) => {
  const { fullName, email, password, role, code } = parse(registerSchema, req.body);

  // The code is checked first: only someone with a valid code can find out whether the email is registered
  if (role === 'mentee') {
    await findMentorByCode(code);
  } else if (!(await MentorInvite.exists({ codeHash: hashCode(code), usedAt: null, expiresAt: { $gt: new Date() } }))) {
    throw new HttpError(400, INVALID_CODE);
  }

  if (await User.exists({ email })) {
    throw new HttpError(409, 'An account with this email already exists');
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

  if (role === 'mentor') {
    // The invite code is atomically marked as used so the same code cannot work twice
    const invite = await MentorInvite.findOneAndUpdate(
      { codeHash: hashCode(code), usedAt: null, expiresAt: { $gt: new Date() } },
      { $set: { usedAt: new Date() } },
      { returnDocument: 'after' }
    );
    if (!invite) throw new HttpError(400, INVALID_CODE);

    try {
      const user = await User.create({
        fullName,
        email,
        passwordHash,
        role: 'mentor',
        inviteCode: await generateUniqueInviteCode(),
      });
      invite.usedBy = user._id;
      await invite.save();
      await authResponse(res, user, 201);
    } catch (err) {
      // If the account was not created, the code can be used again
      await MentorInvite.updateOne({ _id: invite._id }, { $set: { usedAt: null } });
      throw err;
    }
    return;
  }

  const mentor = await findMentorByCode(code);

  const user = await User.create({
    fullName,
    email,
    passwordHash,
    role: 'mentee',
    mentorId: mentor._id,
    mentorLinkStatus: 'pending',
  });
  if (!(await confirmJoin(user._id, mentor._id, code))) {
    await user.deleteOne();
    throw new HttpError(400, INVALID_CODE);
  }
  await notify([mentor._id], 'join_request', `${user.fullName} wants to join your group`);
  await authResponse(res, user, 201);
});

// Sign in
router.post('/login', async (req, res) => {
  const { email, password } = parse(loginSchema, req.body);

  const user = await findPasswordUser(email);
  const ok = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !ok) {
    throw new HttpError(401, 'Email or password is incorrect');
  }
  if (user.deactivatedAt) {
    throw new HttpError(403, 'Your account has been deactivated. Contact the coordinator');
  }

  await authResponse(res, user);
});

// What the login page can offer
router.get('/options', (_req, res) => {
  res.json({ demo: env.demoMode, googleClientId: env.googleClientId, signupOpen: env.signupOpen });
});

/** The account of a Google user, made on the first sign-in. The identity is `sub`: an account is never matched by email. */
const findOrCreateGoogleUser = async (sub: string, email: string, name: string) => {
  const existing = await User.findOne({ googleId: sub });
  if (existing) return { user: existing, created: false };
  if (!env.signupOpen) throw new HttpError(403, 'Sign-ups are closed at the moment.', 'SIGNUP_CLOSED');

  const fullName = (name.trim() || email.split('@')[0]).slice(0, 80);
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

// Demo: is the one-click demo available (the login page shows the buttons only if so)
router.get('/demo', (_req, res) => {
  res.json({ enabled: env.demoMode });
});

// Demo: sign in as the shared demo mentor or mentee (404 when the demo is off, like an unknown route)
router.post('/demo', async (req, res) => {
  if (!env.demoMode) throw new HttpError(404, 'Route not found');
  const { role } = parse(demoSchema, req.body);
  const user = await User.findOne({ email: DEMO_EMAILS[role], isDemo: true, deactivatedAt: null });
  if (!user) throw new HttpError(503, 'The demo is being reset. Try again in a minute.');
  await authResponse(res, user);
});

// Set a new password with the code from the mentor (no sign-in required). On success all old sessions are closed.
router.post('/reset-password', async (req, res) => {
  const { email, code, newPassword } = parse(resetPasswordSchema, req.body);
  const user = await findPasswordUser(email);
  if (!user?.resetCodeHash || !user.resetCodeExpiresAt || user.resetCodeExpiresAt.getTime() < Date.now()) {
    throw new HttpError(400, INVALID_RESET);
  }

  if (!sameHash(user.resetCodeHash, hashCode(code))) {
    // So the code cannot be guessed, it burns after a few failures
    user.resetCodeAttempts += 1;
    if (user.resetCodeAttempts >= RESET_CODE_MAX_ATTEMPTS) {
      user.resetCodeHash = null;
      user.resetCodeExpiresAt = null;
    }
    await user.save();
    throw new HttpError(400, INVALID_RESET);
  }
  if (user.deactivatedAt) {
    throw new HttpError(403, 'Your account has been deactivated. Contact the coordinator');
  }

  user.passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
  user.mustChangePassword = false;
  user.tokenVersion += 1;
  user.resetCodeHash = null;
  user.resetCodeExpiresAt = null;
  user.resetCodeAttempts = 0;
  await user.save();

  await authResponse(res, user);
});

// Current user
router.get('/me', protect, async (req: AuthRequest, res) => {
  res.json(await publicUser(currentUser(req)));
});

// Change password (all old sessions become invalid)
router.post('/change-password', protect, forbidDemo, async (req: AuthRequest, res) => {
  const user = currentUser(req);
  const { currentPassword, newPassword } = parse(changePasswordSchema, req.body);

  if (!user.passwordHash || !(await bcrypt.compare(currentPassword, user.passwordHash))) {
    throw new HttpError(400, 'Current password is incorrect');
  }
  if (currentPassword === newPassword) {
    throw new HttpError(400, 'New password must be different from the old one');
  }

  user.passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
  user.mustChangePassword = false;
  user.tokenVersion += 1;
  await user.save();

  await authResponse(res, user);
});

// Mentee: request to join via a mentor's group code (including switching to a new mentor)
router.post('/join-mentor', protect, forbidDemo, async (req: AuthRequest, res) => {
  const user = currentUser(req);
  if (user.role !== 'mentee') {
    throw new HttpError(403, 'This action is for mentees only');
  }
  if (user.mustChangePassword) {
    throw new HttpError(403, 'Change your password to continue', 'PASSWORD_CHANGE_REQUIRED');
  }

  const { code } = parse(joinMentorSchema, req.body);
  const mentor = await findMentorByCode(code);

  if (user.mentorId?.equals(mentor._id) && user.mentorLinkStatus !== 'none') {
    throw new HttpError(400, 'You have already joined this mentor or your request is pending');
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
  await notify([mentor._id], 'join_request', `${user.fullName} wants to join your group`);
  if (oldMentorId && !oldMentorId.equals(mentor._id)) {
    await notify([oldMentorId], 'mentee_left', `${user.fullName} switched to another mentor and left your group`);
  }

  res.json(await publicUser(joined));
});

export default router;
