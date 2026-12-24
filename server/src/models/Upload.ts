import mongoose, { Schema } from 'mongoose';
import type { FileKind } from '../services/storage';

/**
 * One uploaded file, for the space a user takes up: written when the upload is signed, removed when the file is destroyed
 */
export interface IUpload {
  publicId: string;
  userId: mongoose.Types.ObjectId;
  kind: FileKind;
  // What counts towards the quota: the declared size, until the real one is known
  bytes: number;
  // The size the upload was signed for. Never changed: it is all that the signature let in (0 = there was no signature)
  declared: number;
  // Whether a file with a known size may stay (services/uploadQuota.ts). Set once, null until then.
  verdict: 'kept' | 'refused' | null;
  createdAt: Date;
}

const UploadSchema = new Schema<IUpload>(
  {
    publicId: { type: String, required: true, unique: true, maxlength: 300 },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    kind: { type: String, enum: ['image', 'video', 'raw'], required: true },
    bytes: { type: Number, required: true, min: 0 },
    declared: { type: Number, required: true, min: 0 },
    verdict: { type: String, enum: ['kept', 'refused', null], default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

export default mongoose.model<IUpload>('Upload', UploadSchema);
