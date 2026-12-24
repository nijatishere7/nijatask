import { afterEach, describe, expect, it, vi } from 'vitest';
import api from './api';
import { formatMb, uploadFile } from './uploads';

const signature = { publicId: 'u/1', kind: 'image', uploadUrl: 'https://files.invalid', fields: {} };

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('uploadFile', () => {
  it('cancelling while the signature is requested ends the upload and sends nothing', async () => {
    const send = vi.fn();
    // As in a browser: abort() before send() fires no event
    vi.stubGlobal('XMLHttpRequest', class { upload = {}; open() {} abort() {} send = send; });
    const controller = new AbortController();
    vi.spyOn(api, 'post').mockImplementation(async () => {
      controller.abort();
      return { data: signature };
    });

    await expect(uploadFile(new File(['x'], 'photo.png'), () => {}, controller.signal)).rejects.toThrow('Upload of "photo.png" was cancelled');
    expect(send).not.toHaveBeenCalled();
  }, 1000);

  it('cancelling does not wait for the answer to the signature request', async () => {
    const controller = new AbortController();
    // As in axios: the request ends when its signal is aborted, here the server never answers
    vi.spyOn(api, 'post').mockImplementation(
      (_url, _data, config) => new Promise((_resolve, reject) => config?.signal?.addEventListener?.('abort', () => reject(new Error('canceled'))))
    );

    const upload = uploadFile(new File(['x'], 'photo.png'), () => {}, controller.signal);
    controller.abort();
    await expect(upload).rejects.toThrow('Upload of "photo.png" was cancelled');
  }, 1000);
});

describe('formatMb', () => {
  it('always shows MB; only an empty space is 0', () => {
    const MB = 1024 * 1024;
    expect([0, 1, 0.3 * MB, 12.5 * MB, 50 * MB].map(formatMb)).toEqual(['0 MB', '0.1 MB', '0.3 MB', '12.5 MB', '50 MB']);
  });
});
