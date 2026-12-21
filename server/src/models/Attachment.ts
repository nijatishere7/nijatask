import mongoose, { Schema } from 'mongoose';
import type { FileKind } from '../services/storage';

/** A file attached to a task (mentor material) or a submission (mentee work): the file itself lives on Cloudinary, this is the reference */
export interface IAttachment {
  publicId: string;
  kind: FileKind;
  name: string;
  size: number;
  format: string;
  uploadedBy: mongoose.Types.ObjectId;
  at: Date;
}

export const AttachmentSchema = new Schema<IAttachment>(
  {
    publicId: { type: String, required: true, maxlength: 300 },
    kind: { type: String, enum: ['image', 'video', 'raw'], required: true },
    name: { type: String, required: true, maxlength: 200 },
    size: { type: Number, required: true, min: 0 },
    format: { type: String, default: '', maxlength: 10 },
    uploadedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    at: { type: Date, required: true },
  },
  { _id: false }
);
