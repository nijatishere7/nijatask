import type { QueryFilter, Types } from 'mongoose';
import { LIMITS } from '../config/limits';
import Upload, { type IUpload } from '../models/Upload';
import { HttpError } from '../utils/http';
import { storage, type FileKind } from './storage';

/** The file space of each user: the sum of their Upload rows, which exist from the signature until the file is destroyed */

type FileSize = Pick<IUpload, 'publicId' | 'userId' | 'kind' | 'bytes'>;

export const quotaFull = () =>
  new HttpError(
    400,
    `You've used your ${LIMITS.fileBytesPerUser / 1024 / 1024} MB of file space. Delete some files to add more. Your Profile page shows what takes up space.`
  );

/** Bytes these files count for */
export const usedSpace = async (files: QueryFilter<IUpload>): Promise<number> => {
  const [total] = await Upload.aggregate<{ bytes: number }>([{ $match: files }, { $group: { _id: null, bytes: { $sum: '$bytes' } } }]);
  return total?.bytes ?? 0;
};

const fitsQuota = async (userId: Types.ObjectId): Promise<boolean> => (await usedSpace({ userId })) <= LIMITS.fileBytesPerUser;

/**
 * Takes the space of a file that is about to be uploaded; 400 if there is not enough.
 * The row is written before the sum is read: requests made at once see each other, so they cannot pass together.
 */
export const reserveSpace = async (file: FileSize): Promise<void> => {
  await Upload.create({ ...file, declared: file.bytes });
  if (await fitsQuota(file.userId)) return;
  await Upload.deleteOne({ publicId: file.publicId });
  throw quotaFull();
};

/**
 * The row of a file that is being attached. Without one the file was destroyed (and maybe sent again with the old signature):
 * it gets a row that lets nothing in. Attaches made at once share it, MongoDB repeats an upsert that collides on publicId.
 */
export const rowForAttaching = ({ publicId, userId, kind }: Omit<FileSize, 'bytes'>) =>
  Upload.findOneAndUpdate({ publicId }, { $setOnInsert: { userId, kind, bytes: 0, declared: 0 } }, { upsert: true, returnDocument: 'after' });

/**
 * Stores the real size and decides whether the file may stay: it is no larger than declared, or it fits the quota.
 * The first decision is final. Requests that overlap (an attach and a notification) all get the same answer, so a file
 * one of them attaches is never destroyed by another. A row that is gone means the file is being or was destroyed.
 */
export const mayStay = async ({ _id, userId, declared }: Pick<IUpload, 'userId' | 'declared'> & { _id: Types.ObjectId }, bytes: number): Promise<boolean> => {
  await Upload.updateOne({ _id }, { $set: { bytes } });
  const verdict = bytes <= declared || (await fitsQuota(userId)) ? 'kept' : 'refused';
  await Upload.updateOne({ _id, verdict: null }, { $set: { verdict } });
  return (await Upload.findById(_id))?.verdict === 'kept';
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
