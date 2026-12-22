import { storage, type FileKind } from './storage';
import { FOLDER, isFileUsed, userPrefix } from './attachments';

/** Do not touch freshly uploaded files whose form has not been submitted yet */
export const ORPHAN_GRACE_MS = 24 * 3600 * 1000;
const KINDS: FileKind[] = ['image', 'video', 'raw'];

export interface OrphanFile {
  publicId: string;
  kind: FileKind;
}

/** Files uploaded but never attached to a task or submission, older than 24 hours */
export const findOrphanFiles = async (now = Date.now()): Promise<OrphanFile[]> => {
  const cutoff = now - ORPHAN_GRACE_MS;
  const orphans: OrphanFile[] = [];
  for (const kind of KINDS) {
    for (const f of await storage.list(`${FOLDER}/`, kind)) {
      if (f.createdAt.getTime() > cutoff) continue;
      if (!(await isFileUsed(f.publicId))) orphans.push({ publicId: f.publicId, kind });
    }
  }
  return orphans;
};

/** Deletes the files; one failure does not stop the rest */
export const deleteFiles = async (files: OrphanFile[]): Promise<{ deleted: number; failed: number }> => {
  let failed = 0;
  for (const f of files) {
    await storage.destroy(f.publicId, f.kind).catch((err) => {
      failed++;
      console.error('[cleanup] could not delete:', f.publicId, err);
    });
  }
  return { deleted: files.length - failed, failed };
};

/** For account deletion: the user's unused files, however new (also the ones never attached). A storage error is only logged. */
export const deleteUserFiles = async (userId: unknown): Promise<void> => {
  if (!storage.enabled) return;
  try {
    const unused: OrphanFile[] = [];
    for (const kind of KINDS) {
      for (const { publicId } of await storage.list(userPrefix(userId), kind)) {
        if (!(await isFileUsed(publicId))) unused.push({ publicId, kind });
      }
    }
    await deleteFiles(unused);
  } catch (err) {
    console.error('[cleanup] could not delete the files of a deleted user:', String(userId), err);
  }
};
