import type { Types } from 'mongoose';
import { LIMITS } from '../config/limits';
import Upload, { type IUpload } from '../models/Upload';
import { HttpError } from '../utils/http';
import { storage, type FileKind } from './storage';

/** The file space of each user: the sum of their Upload rows, which exist from the signature until the file is destroyed */

type FileSize = Pick<IUpload, 'publicId' | 'userId' | 'kind' | 'bytes'>;

export const quotaFull = () =>
  new HttpError(400, `You've used your ${LIMITS.fileBytesPerUser / 1024 / 1024} MB of file space. Delete some files to add more.`);

const fitsQuota = async (userId: Types.ObjectId): Promise<boolean> => {
  const [total] = await Upload.aggregate<{ bytes: number }>([{ $match: { userId } }, { $group: { _id: null, bytes: { $sum: '$bytes' } } }]);
  return (total?.bytes ?? 0) <= LIMITS.fileBytesPerUser;
};

/**
 * Takes the space of a file that is about to be uploaded; 400 if there is not enough.
 * The row is written before the sum is read: requests made at once see each other, so they cannot pass together.
 */
export const reserveSpace = async (file: FileSize): Promise<void> => {
  await Upload.create(file);
  if (await fitsQuota(file.userId)) return;
  await Upload.deleteOne({ publicId: file.publicId });
  throw quotaFull();
};

/**
 * Stores the real size of a file and says whether it may stay. Only a file larger than declared can break the quota:
 * one sent as declared was let in when it was signed, whatever another request has reserved for a moment since.
 */
export const storeRealSize = async ({ publicId, userId, bytes }: Omit<FileSize, 'kind'>): Promise<boolean> => {
  const before = await Upload.findOneAndUpdate({ publicId }, { $set: { bytes } }, { returnDocument: 'before' });
  return !before || bytes <= before.bytes || fitsQuota(userId);
};

/** The same for a file that is being attached. Without a row it was destroyed and sent again with the old signature: it counts again. */
export const claimSpace = async (file: FileSize): Promise<boolean> => {
  if (await Upload.exists({ publicId: file.publicId })) return storeRealSize(file);
  await Upload.create(file);
  return fitsQuota(file.userId);
};

/**
 * The one place where files are destroyed, so that the row always goes with the file.
 * If the file cannot be destroyed this throws and the row stays: the file still takes up space.
 */
export const destroyFile = async (publicId: string, kind: FileKind): Promise<void> => {
  await storage.destroy(publicId, kind);
  // With the kind: a file sent as another kind than signed for does not take the row of the right one with it
  await Upload.deleteOne({ publicId, kind });
};
