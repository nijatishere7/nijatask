import { gzipSync, gunzipSync } from 'node:zlib';
import mongoose from 'mongoose';

const { EJSON } = mongoose.mongo.BSON;

interface BackupFile {
  meta: { app: 'nijatask'; createdAt: string; counts: Record<string, number> };
  collections: Record<string, unknown[]>;
}

const db = () => {
  const d = mongoose.connection.db;
  if (!d) throw new Error('No database connection');
  return d;
};

// shortcut: everything is kept in memory — fine for a small database, switch to mongodump if it reaches tens of MB
/** Returns all collections as gzipped canonical EJSON (ObjectId and Date types are preserved) */
export const exportDatabase = async (): Promise<{ data: Buffer; counts: Record<string, number> }> => {
  const collections: Record<string, unknown[]> = {};
  const counts: Record<string, number> = {};
  const infos = await db().listCollections({}, { nameOnly: true }).toArray();
  for (const { name } of infos) {
    if (name.startsWith('system.')) continue;
    collections[name] = await db().collection(name).find().toArray();
    counts[name] = collections[name].length;
  }
  const file: BackupFile = {
    meta: { app: 'nijatask', createdAt: new Date().toISOString(), counts },
    collections,
  };
  return { data: gzipSync(EJSON.stringify(file, { relaxed: false })), counts };
};

/** Reads and validates the file, does not touch the database */
export const readBackup = (data: Buffer): BackupFile => {
  let file: BackupFile;
  try {
    file = EJSON.parse(gunzipSync(data).toString('utf8'), { relaxed: false }) as BackupFile;
  } catch {
    throw new Error('Could not read the file: it is not a NijaTask backup or it is corrupted');
  }
  if (file?.meta?.app !== 'nijatask' || typeof file.collections !== 'object') {
    throw new Error('The file is not a NijaTask backup');
  }
  // canonical parse returns counts as Int32 objects
  for (const k of Object.keys(file.meta.counts)) file.meta.counts[k] = Number(file.meta.counts[k]);
  return file;
};

/** Fully replaces the contents of the collections in the file. Collections not in the file are left alone. */
export const importDatabase = async (data: Buffer): Promise<Record<string, number>> => {
  const file = readBackup(data);
  const counts: Record<string, number> = {};
  for (const [name, docs] of Object.entries(file.collections)) {
    const col = db().collection(name);
    await col.deleteMany({});
    if (docs.length > 0) await col.insertMany(docs as mongoose.mongo.OptionalId<mongoose.mongo.Document>[]);
    counts[name] = docs.length;
  }
  return counts;
};
