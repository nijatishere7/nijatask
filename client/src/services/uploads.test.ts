import { afterEach, describe, expect, it, vi } from 'vitest';
import api from './api';
import { uploadFile } from './uploads';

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
});
