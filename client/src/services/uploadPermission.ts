/** A signed permission to upload one file. The server reserves space for each one it gives, so a retry must not ask for another. */
export interface Permission {
  /** When it was asked for, by this device's clock */
  askedAt: number;
}

/** Cloudinary accepts a signature for an hour. The rest is a margin for an upload on a slow connection. */
const REUSE_MS = 40 * 60_000;

export const canReuse = (permission: Permission | undefined, now: number): permission is Permission =>
  permission !== undefined && now >= permission.askedAt && now - permission.askedAt < REUSE_MS;

/** The file service did not accept the permission itself (the file may be fine) */
export class PermissionRefused extends Error {}

/** An invalid signature is a 401; an expired one can also be a 400, like a refused file, so there the text decides */
export const isPermissionRefused = (status: number, body: string): boolean =>
  status === 401 || status === 403 || (status === 400 && /stale request|invalid signature/i.test(body));

/**
 * Sends a file with the permission kept from an earlier try, or with a new one; returns the one that worked.
 * If the earlier try did arrive and only its answer was lost, the second one succeeds too: with overwrite=false Cloudinary
 * keeps the file it has and answers with 200 ("existing": true). A kept permission that is refused is replaced once.
 */
export const withPermission = async <P extends Permission>(
  store: WeakMap<object, P>,
  file: object,
  ask: () => Promise<P>,
  send: (permission: P) => Promise<void>
): Promise<P> => {
  const kept = store.get(file);
  const reused = canReuse(kept, Date.now());
  const permission = reused ? kept : await ask();
  store.set(file, permission);
  try {
    await send(permission);
    return permission;
  } catch (err) {
    if (!(err instanceof PermissionRefused)) throw err;
    store.delete(file);
    if (!reused) throw err;
    return withPermission(store, file, ask, send);
  }
};
