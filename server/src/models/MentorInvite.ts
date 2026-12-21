import mongoose, { Schema } from 'mongoose';

/**
 * One-time invite code for mentor registration, with an expiry.
 * The code itself is not stored, only its SHA-256 hash.
 * Codes are created with the `npm run mentor-invite` command.
 */
export interface IMentorInvite {
  codeHash: string;
  label: string;
  expiresAt: Date;
  usedAt: Date | null;
  usedBy: mongoose.Types.ObjectId | null;
  createdAt: Date;
}

const MentorInviteSchema = new Schema<IMentorInvite>(
  {
    codeHash: { type: String, required: true, unique: true },
    label: { type: String, required: true, trim: true },
    expiresAt: { type: Date, required: true },
    usedAt: { type: Date, default: null },
    usedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

export default mongoose.model<IMentorInvite>('MentorInvite', MentorInviteSchema);
