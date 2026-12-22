import mongoose, { Schema } from 'mongoose';
import type { FileKind } from '../services/storage';

/**
 * One uploaded file, for the space a user takes up: written when the upload is signed (with the declared size),
 * removed when the file is destroyed. The size is corrected as soon as Cloudinary reports the real one.
 */
export interface IUpload {
  publicId: string;
  userId: mongoose.Types.ObjectId;
  kind: FileKind;
  bytes: number;
  createdAt: Date;
}

const UploadSchema = new Schema<IUpload>(
  {
    publicId: { type: String, required: true, unique: true, maxlength: 300 },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    kind: { type: String, enum: ['image', 'video', 'raw'], required: true },
    bytes: { type: Number, required: true, min: 0 },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

export default mongoose.model<IUpload>('Upload', UploadSchema);
