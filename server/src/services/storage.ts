import { createHash, timingSafeEqual } from 'node:crypto';
import { v2 as cloudinary } from 'cloudinary';
import { env } from '../config/env';

/**
 * File storage: Cloudinary (free plan). Render's disk is ephemeral, so files are not stored on the server:
 * the browser uploads the file straight to Cloudinary with a signed request, the server only keeps the reference (publicId).
 * Files are of the "authenticated" type: there is no public link, only the server hands out time-limited signed links.
 */
export type FileKind = 'image' | 'video' | 'raw';

export interface StoredFile {
  publicId: string;
  createdAt: Date;
  bytes: number;
}

/** Lifetime of a view/download link */
const URL_TTL_S = 2 * 3600;
/** An upload notification older than this is not accepted */
const NOTIFICATION_MAX_AGE_S = 2 * 3600;

const cfg = env.cloudinary;
if (cfg) cloudinary.config({ cloud_name: cfg.cloudName, api_key: cfg.apiKey, api_secret: cfg.apiSecret, secure: true });

const nowS = () => Math.floor(Date.now() / 1000);

/**
 * The highest used share (0-1) in Cloudinary's usage report. Plans differ in what they limit: the free one counts
 * everything in `credits`, others limit storage, bandwidth and transformations apart. Missing fields are skipped.
 */
export const highestShare = (report: unknown): number => {
  const shares = Object.values((report ?? {}) as Record<string, unknown>).flatMap((entry) => {
    const { usage, limit, used_percent: percent } = (entry ?? {}) as Record<string, unknown>;
    if (typeof usage === 'number' && typeof limit === 'number' && limit > 0) return [usage / limit];
    return typeof percent === 'number' ? [percent / 100] : [];
  });
  if (shares.length === 0) throw new Error('The usage report has no limits');
  return Math.max(...shares);
};

/** In tests the methods are replaced with fake versions (no requests to a real account) */
export const storage = {
  enabled: cfg !== null,

  /** Signed fields for the browser's direct upload; the server picks the publicId */
  signUpload(publicId: string, kind: FileKind, formats: string[]) {
    const params: Record<string, string> = {
      timestamp: String(nowS()),
      public_id: publicId,
      type: 'authenticated',
      // Prevents other content from being written over a file already verified with the same signature
      overwrite: 'false',
    };
    if (kind !== 'raw') params.allowed_formats = formats.join(',');
    // Cloudinary cannot limit the size of a direct upload, so it reports each one (routes/internal.ts)
    if (env.publicUrl) params.notification_url = `${env.publicUrl}/api/internal/cloudinary`;
    const signature = cloudinary.utils.api_sign_request(params, cfg!.apiSecret);
    return {
      uploadUrl: `https://api.cloudinary.com/v1_1/${cfg!.cloudName}/${kind}/upload`,
      fields: { ...params, api_key: cfg!.apiKey, signature },
    };
  },

  /**
   * Whether a notification really comes from Cloudinary: a hex digest of the raw body, the timestamp and the API secret.
   * Not the SDK's check: that one knows only the configured algorithm, takes a timestamp that is no number and does not
   * compare in constant time. The digits matter: what is signed for an upload ends in a word, so that signature never fits here.
   */
  verifyNotification(body: Buffer, timestamp = '', signature = ''): boolean {
    if (!cfg || !/^\d{1,12}$/.test(timestamp) || Number(timestamp) < nowS() - NOTIFICATION_MAX_AGE_S) return false;
    const algorithm = /^[0-9a-f]{40}$/i.test(signature) ? 'sha1' : /^[0-9a-f]{64}$/i.test(signature) ? 'sha256' : null;
    if (!algorithm) return false;
    const expected = createHash(algorithm).update(body).update(timestamp + cfg.apiSecret).digest();
    return timingSafeEqual(expected, Buffer.from(signature, 'hex'));
  },

  /** How much of the plan's allowance is used (0-1) */
  async usedShare(): Promise<number> {
    return highestShare(await cloudinary.api.usage());
  },

  /** Real size and format of an uploaded file (null if it does not exist) */
  async inspect(publicId: string, kind: FileKind): Promise<{ bytes: number; format: string } | null> {
    try {
      const r = await cloudinary.api.resource(publicId, { resource_type: kind, type: 'authenticated' });
      return { bytes: Number(r.bytes) || 0, format: String(r.format ?? '') };
    } catch (err) {
      if ((err as { error?: { http_code?: number } })?.error?.http_code === 404) return null;
      throw err;
    }
  },

  /** Time-limited signed link: with download=true the browser downloads the file */
  url(publicId: string, kind: FileKind, format: string, download = false, ttlS = URL_TTL_S): string {
    return cloudinary.utils.private_download_url(publicId, kind === 'raw' ? '' : format, {
      resource_type: kind,
      type: 'authenticated',
      expires_at: nowS() + ttlS,
      attachment: download,
    });
  },

  /** All files in the folder (for the cleanup script) */
  async list(prefix: string, kind: FileKind): Promise<StoredFile[]> {
    const out: StoredFile[] = [];
    let cursor: string | undefined;
    do {
      const r = await cloudinary.api.resources({
        type: 'authenticated',
        resource_type: kind,
        prefix,
        max_results: 500,
        next_cursor: cursor,
      });
      for (const f of r.resources) out.push({ publicId: f.public_id, createdAt: new Date(f.created_at), bytes: Number(f.bytes) || 0 });
      cursor = r.next_cursor;
    } while (cursor);
    return out;
  },

  /** Not to be called directly: destroyFile (services/uploadQuota.ts) also frees the user's space */
  async destroy(publicId: string, kind: FileKind): Promise<void> {
    await cloudinary.uploader.destroy(publicId, { resource_type: kind, type: 'authenticated', invalidate: true });
  },
};
