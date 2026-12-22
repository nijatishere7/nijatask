import { storage } from '../services/storage';
import { findFileProblems, fixFileProblems } from '../services/cleanup';
import { runCli } from './_cli';

const USAGE = 'npm run cleanup-files [-- --yes]';

// Deletes files that were uploaded but never attached anywhere (the form was not submitted or failed) or are too large,
// and brings the space each user takes up in line with the stored files.
// The same job runs once a day via POST /api/internal/cleanup-files (docs/OPERATIONS.md).
runCli(USAGE, { yes: { type: 'boolean' } }, async (values) => {
  if (!storage.enabled) throw new Error('Cloudinary settings (CLOUDINARY_*) are missing');

  const problems = await findFileProblems();
  const { orphans, missing, sizes } = problems;
  console.log(`\nUnused files (older than 24 hours or too large): ${orphans.length}`);
  console.log(`Unfinished uploads: ${missing.length}, sizes to correct: ${sizes.length}`);
  const found = orphans.length + missing.length + sizes.length > 0;
  if (!found || !values.yes) {
    if (found) console.log('To delete and correct them, repeat the command with --yes.\n');
    return;
  }

  const { deleted, failed } = await fixFileProblems(problems);
  console.log(`Deleted: ${deleted}, failed: ${failed}\n`);
});
