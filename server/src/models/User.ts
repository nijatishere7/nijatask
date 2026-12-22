import mongoose, { Schema, HydratedDocument } from 'mongoose';

export type Role = 'mentor' | 'mentee';
/** A mentee's link to a mentor: none → (enters code) → pending → (mentor approves) → approved */
export type MentorLinkStatus = 'none' | 'pending' | 'approved';

export interface IUser {
  fullName: string;
  // Display data only: several accounts may share it
  email: string;
  // Google's permanent ID of the account (demo accounts have none)
  googleId?: string;
  role: Role;
  // Mentees only
  mentorId: mongoose.Types.ObjectId | null;
  mentorLinkStatus: MentorLinkStatus;
  // Mentors only: the join code for mentees
  inviteCode?: string;
  // When incremented, old tokens become invalid (deactivation etc.)
  tokenVersion: number;
  // If the coordinator has deactivated the account (access ended, mentor left): sign-in is blocked, history is kept
  deactivatedAt: Date | null;
  // Shared demo account: sensitive actions (group code, removing mentees etc.) are blocked
  isDemo: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export type UserDoc = HydratedDocument<IUser>;

const UserSchema = new Schema<IUser>(
  {
    fullName: { type: String, required: true, trim: true, maxlength: 80 },
    email: { type: String, required: true, lowercase: true, trim: true },
    googleId: { type: String, unique: true, sparse: true },
    role: { type: String, enum: ['mentor', 'mentee'], required: true },
    mentorId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    mentorLinkStatus: { type: String, enum: ['none', 'pending', 'approved'], default: 'none' },
    inviteCode: { type: String, unique: true, sparse: true, uppercase: true, trim: true },
    tokenVersion: { type: Number, default: 0 },
    deactivatedAt: { type: Date, default: null },
    isDemo: { type: Boolean, default: false },
  },
  { timestamps: true }
);

UserSchema.index({ mentorId: 1, mentorLinkStatus: 1 });

const User = mongoose.model<IUser>('User', UserSchema);
export default User;

/** The one account behind an email, for the CLI scripts. Google accounts can share an email, so it never guesses between two. */
export const findOneByEmail = async (email: string, filter: Record<string, unknown> = {}): Promise<UserDoc | null> => {
  const users = await User.find({ ...filter, email: email.trim().toLowerCase() });
  if (users.length > 1) {
    const list = users.map((u) => `${u._id} (${u.role}, ${u.isDemo ? 'demo' : u.googleId ? 'Google' : 'no sign-in'})`).join(', ');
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
