import mongoose from 'mongoose';
import { storage, type FileKind } from './storage';
import { deleteFiles, type OrphanFile } from './cleanup';
import { FOLDER } from './attachments';

export const FILE_KINDS: FileKind[] = ['image', 'video', 'raw'];

export interface ResetTargets {
  collections: { name: string; count: number }[];
  files: OrphanFile[];
}

const connectedDb = () => {
  const db = mongoose.connection.db;
  if (!db) throw new Error('No database connection');
  return db;
};

/** What a full reset would delete: every collection's documents and the files in the nijatask/ Cloudinary folder */
export const listResetTargets = async (): Promise<ResetTargets> => {
  const db = connectedDb();
  const names = (await db.listCollections({}, { nameOnly: true }).toArray())
    .map((c) => c.name)
    .filter((name) => !name.startsWith('system.'))
    .sort();
  const collections = await Promise.all(
    names.map(async (name) => ({ name, count: await db.collection(name).countDocuments() }))
  );

  const files = storage.enabled
    ? (
        await Promise.all(
          FILE_KINDS.map(async (kind) => (await storage.list(`${FOLDER}/`, kind)).map((f) => ({ publicId: f.publicId, kind })))
        )
      ).flat()
    : [];
  return { collections, files };
};

/** Deletes the files first (if interrupted, the database is still intact), then empties the collections. Indexes stay in place. */
export const wipeAll = async (targets: ResetTargets): Promise<void> => {
  if (targets.files.length > 0) {
    const { deleted, failed } = await deleteFiles(targets.files);
    console.log(`\nCloudinary: deleted ${deleted}, failed ${failed}`);
    if (failed > 0) throw new Error('Some files could not be deleted; the database was left untouched. Run the script again');
  }
  const db = connectedDb();
  for (const { name } of targets.collections) await db.collection(name).deleteMany({});
};
