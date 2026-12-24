import api, { getErrorMessage } from './api';
import type { AttachmentRef, FileKind, UploadConfig } from '../types';
import { PermissionRefused, isPermissionRefused, withPermission, type Permission } from './uploadPermission';

let configPromise: Promise<UploadConfig> | null = null;

/** Upload rules are fetched from the server once (on error, asked again next time) */
export const getUploadConfig = (): Promise<UploadConfig> => {
  configPromise ??= api
    .get<UploadConfig>('/uploads/config')
    .then((r) => r.data)
    .catch((err) => {
      configPromise = null;
      throw err;
    });
  return configPromise;
};

export const extOf = (name: string) => (name.includes('.') ? name.split('.').pop()!.toLowerCase() : '');

export const formatBytes = (bytes: number) =>
  bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1).replace('.0', '')} MB`;

/** For the space in use, always in MB: the smallest file still shows as 0.1 */
export const formatMb = (bytes: number) => `${Math.max(bytes > 0 ? 0.1 : 0, bytes / 1024 / 1024).toFixed(1).replace('.0', '')} MB`;

const KIND_LABEL: Record<FileKind, string> = { image: 'Image', video: 'Video', raw: 'Document' };

/** Same check as the server, before uploading: returns an error text if the file is not acceptable */
export const checkFile = (file: File, config: UploadConfig): string | null => {
  const kind = config.extensions[extOf(file.name)];
  if (!kind) return `"${file.name}" is not an accepted file type. Allowed types: ${Object.keys(config.extensions).join(', ')}`;
  if (file.size === 0) return `"${file.name}" is empty`;
  if (file.size > config.limits[kind]) {
    return `"${file.name}" is too large (${formatBytes(file.size)}). ${KIND_LABEL[kind]} files can be at most ${formatBytes(config.limits[kind])}`;
  }
  return null;
};

interface SignResponse extends Permission {
  publicId: string;
  kind: FileKind;
  uploadUrl: string;
  fields: Record<string, string>;
}

const cancelled = (file: File) => new Error(`Upload of "${file.name}" was cancelled`);

/** By chosen file, so that a retry of the same one does not take up space again */
const permissions = new WeakMap<File, SignResponse>();

/** If no bytes move for this long, the upload is aborted (so a weak network does not wait forever) */
const STALL_MS = 60_000;

/**
 * Uploads the file straight to Cloudinary (the server only signs) and returns a reference to attach to the task.
 * onProgress reports a 0-100 percentage; the user can cancel the upload with signal.
 */
export const uploadFile = async (file: File, onProgress: (percent: number) => void, signal?: AbortSignal): Promise<AttachmentRef> => {
  const ask = async (): Promise<SignResponse> => {
    // Before the request: the hour of the signature starts a little later
    const askedAt = Date.now();
    try {
      const { data } = await api.post<Omit<SignResponse, 'askedAt'>>('/uploads/sign', { name: file.name, size: file.size, mime: file.type }, { signal });
      return { ...data, askedAt };
    } catch (err) {
      // If the server had already reserved the space, its daily cleanup frees it
      if (signal?.aborted) throw cancelled(file);
      throw new Error(getErrorMessage(err, `Could not upload "${file.name}"`), { cause: err });
    }
  };
  const { publicId, kind } = await withPermission(permissions, file, ask, (sign) => sendFile(file, sign, onProgress, signal));
  return { publicId, kind, name: file.name };
};

const sendFile = async (file: File, sign: SignResponse, onProgress: (percent: number) => void, signal?: AbortSignal): Promise<void> => {
  // Cancelled just as the signature arrived: aborting a request that was not sent fires no event
  if (signal?.aborted) throw cancelled(file);

  const form = new FormData();
  Object.entries(sign.fields).forEach(([k, v]) => form.append(k, v));
  form.append('file', file);

  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    let lastActivity = Date.now();
    let stalled = false;
    const watchdog = setInterval(() => {
      if (Date.now() - lastActivity < STALL_MS) return;
      stalled = true;
      xhr.abort();
    }, 5000);
    const onCancel = () => xhr.abort();
    const done = () => {
      clearInterval(watchdog);
      signal?.removeEventListener('abort', onCancel);
    };

    xhr.open('POST', sign.uploadUrl);
    xhr.upload.onprogress = (e) => {
      lastActivity = Date.now();
      if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () => {
      done();
      if (xhr.status >= 200 && xhr.status < 300) return resolve();
      const message = `Could not upload "${file.name}" (the file service rejected it)`;
      reject(isPermissionRefused(xhr.status, xhr.responseText) ? new PermissionRefused(message) : new Error(message));
    };
    xhr.onerror = () => {
      done();
      reject(new Error(`Could not upload "${file.name}". Check your internet connection`));
    };
    xhr.onabort = () => {
      done();
      reject(stalled ? new Error(`Could not upload "${file.name}": the connection did not respond for 1 minute. Try again`) : cancelled(file));
    };
    signal?.addEventListener('abort', onCancel);
    xhr.send(form);
  });
};
