import mongoose, { Schema, HydratedDocument } from 'mongoose';

export type Role = 'mentor' | 'mentee';
/** A mentee's link to a mentor: none → (enters code) → pending → (mentor approves) → approved */
export type MentorLinkStatus = 'none' | 'pending' | 'approved';

export interface IUser {
  fullName: string;
  // Display data only for Google accounts, which may share it
  email: string;
  // Password accounts only
  passwordHash?: string;
  // Google accounts only: Google's permanent ID of the account
  googleId?: string;
  role: Role;
  // Mentees only
  mentorId: mongoose.Types.ObjectId | null;
  mentorLinkStatus: MentorLinkStatus;
  // Mentors only: the join code for mentees
  inviteCode?: string;
  // Must change the password on first sign-in after a password reset
  mustChangePassword: boolean;
  // When incremented, old tokens become invalid (password change etc.)
  tokenVersion: number;
  // One-time password reset code given by the mentor (hash), its expiry and failed attempts
  resetCodeHash: string | null;
  resetCodeExpiresAt: Date | null;
  resetCodeAttempts: number;
  // If the coordinator has deactivated the account (access ended, mentor left): sign-in is blocked, history is kept
  deactivatedAt: Date | null;
  // Shared demo account: sensitive actions (password, group code, removing mentees) are blocked
  isDemo: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export type UserDoc = HydratedDocument<IUser>;

const UserSchema = new Schema<IUser>(
  {
    fullName: { type: String, required: true, trim: true, maxlength: 80 },
    email: { type: String, required: true, lowercase: true, trim: true },
    passwordHash: { type: String },
    googleId: { type: String, unique: true, sparse: true },
    role: { type: String, enum: ['mentor', 'mentee'], required: true },
    mentorId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    mentorLinkStatus: { type: String, enum: ['none', 'pending', 'approved'], default: 'none' },
    inviteCode: { type: String, unique: true, sparse: true, uppercase: true, trim: true },
    mustChangePassword: { type: Boolean, default: false },
    tokenVersion: { type: Number, default: 0 },
    deactivatedAt: { type: Date, default: null },
    isDemo: { type: Boolean, default: false },
    resetCodeHash: { type: String, default: null },
    resetCodeExpiresAt: { type: Date, default: null },
    resetCodeAttempts: { type: Number, default: 0 },
  },
  { timestamps: true }
);

UserSchema.index({ mentorId: 1, mentorLinkStatus: 1 });
// One password account per email. Its own name, so it never collides with the old fully unique `email_1` (config/migrations.ts).
UserSchema.index(
  { email: 1 },
  { name: 'email_password_unique', unique: true, partialFilterExpression: { passwordHash: { $exists: true } } }
);

const User = mongoose.model<IUser>('User', UserSchema);
export default User;

/** The one account behind an email, for the CLI scripts. Google accounts can share an email, so it never guesses between two. */
export const findOneByEmail = async (email: string, filter: Record<string, unknown> = {}): Promise<UserDoc | null> => {
  const users = await User.find({ ...filter, email: email.trim().toLowerCase() });
  if (users.length > 1) {
    const list = users.map((u) => `${u._id} (${u.role}, ${u.googleId ? 'Google' : 'password'})`).join(', ');
    throw new Error(`More than one account uses ${email}: ${list}`);
  }
  return users[0] ?? null;
};

/** ID of the mentee's currently approved mentor (null if none) */
export const approvedMentorId = (user: UserDoc): string | null =>
  user.role === 'mentee' && user.mentorLinkStatus === 'approved' && user.mentorId
    ? user.mentorId.toString()
    : null;

/** A mentor's approved mentees */
export const findApprovedMentees = (mentorId: string | mongoose.Types.ObjectId) =>
  User.find({ role: 'mentee', mentorId, mentorLinkStatus: 'approved' })
    .select('fullName email')
    .sort({ fullName: 1 });
