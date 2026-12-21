import { storage } from '../services/storage';
import { deleteFiles, findOrphanFiles } from '../services/cleanup';
import { runCli } from './_cli';

const USAGE = 'npm run cleanup-files [-- --yes]';

// Deletes files that were uploaded but never attached anywhere (the form was not submitted or failed).
// The same job can also run automatically once a day via POST /api/internal/cleanup-files (README).
runCli(USAGE, { yes: { type: 'boolean' } }, async (values) => {
  if (!storage.enabled) throw new Error('Cloudinary settings (CLOUDINARY_*) are missing');

  const orphans = await findOrphanFiles();
  console.log(`\nUnused files (older than 24 hours): ${orphans.length}`);
  if (orphans.length === 0 || !values.yes) {
    if (orphans.length > 0) console.log('To delete them, repeat the command with --yes.\n');
    return;
  }

  const { deleted, failed } = await deleteFiles(orphans);
  console.log(`Deleted: ${deleted}, failed: ${failed}\n`);
});
