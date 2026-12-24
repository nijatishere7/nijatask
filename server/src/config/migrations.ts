import User from '../models/User';

/**
 * Brings the indexes of an existing database up to the current schema. Harmless if it runs again.
 */
export const runMigrations = async (): Promise<void> => {
  // Email used to be unique, for every account or for password accounts only; accounts can share one now. No collection yet = nothing to drop.
  const indexes = await User.collection.indexes().catch((err: { codeName?: string }) => {
    if (err.codeName === 'NamespaceNotFound') return [];
    throw err;
  });
  for (const { name, unique } of indexes) {
    if (!unique || (name !== 'email_1' && name !== 'email_password_unique')) continue;
    await User.collection.dropIndex(name);
    console.log(`[migration] the unique email index ${name} was dropped`);
  }
  // Built before requests are served: the unique indexes are what stops two accounts being made at once
  await User.createIndexes();
};
