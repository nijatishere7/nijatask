import mongoose, { Schema, HydratedDocument } from 'mongoose';

export type Role = 'mentor' | 'mentee';
/** A mentee's link to a mentor: none → (enters code) → pending → (mentor approves) → approved */
export type MentorLinkStatus = 'none' | 'pending' | 'approved';

export interface IUser {
  fullName: string;
  email: string;
  passwordHash: string;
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
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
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

const User = mongoose.model<IUser>('User', UserSchema);
export default User;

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
