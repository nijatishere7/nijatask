import { v2 as cloudinary } from 'cloudinary';
import { env } from '../config/env';

/**
 * File storage: Cloudinary (free plan). Render's disk is ephemeral, so files are not stored on the server:
 * the browser uploads the file straight to Cloudinary with a signed request, the server only keeps the reference (publicId).
 * Files are of the "authenticated" type: there is no public link, only the server hands out time-limited signed links.
 */
export type FileKind = 'image' | 'video' | 'raw';

/** Lifetime of a view/download link */
const URL_TTL_S = 2 * 3600;

const cfg = env.cloudinary;
if (cfg) cloudinary.config({ cloud_name: cfg.cloudName, api_key: cfg.apiKey, api_secret: cfg.apiSecret, secure: true });

const nowS = () => Math.floor(Date.now() / 1000);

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
    const signature = cloudinary.utils.api_sign_request(params, cfg!.apiSecret);
    return {
      uploadUrl: `https://api.cloudinary.com/v1_1/${cfg!.cloudName}/${kind}/upload`,
      fields: { ...params, api_key: cfg!.apiKey, signature },
    };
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
  async list(prefix: string, kind: FileKind): Promise<{ publicId: string; createdAt: Date }[]> {
    const out: { publicId: string; createdAt: Date }[] = [];
    let cursor: string | undefined;
    do {
      const r = await cloudinary.api.resources({
        type: 'authenticated',
        resource_type: kind,
        prefix,
        max_results: 500,
        next_cursor: cursor,
      });
      for (const f of r.resources) out.push({ publicId: f.public_id, createdAt: new Date(f.created_at) });
      cursor = r.next_cursor;
    } while (cursor);
    return out;
  },

  async destroy(publicId: string, kind: FileKind): Promise<void> {
    await cloudinary.uploader.destroy(publicId, { resource_type: kind, type: 'authenticated', invalidate: true });
  },
};
