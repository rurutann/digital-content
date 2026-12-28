import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ExpiredPhotoDownloadUrlError,
  MAX_CONCURRENT_DOWNLOAD_FETCHES,
  prepareFiles,
  savePreparedFiles,
} from './download';

function sources(count: number) {
  return Array.from({ length: count }, (_, index) => ({
    url: `/photo-${index}`,
    fileName: `photo-${index}.jpg`,
  }));
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('photo download utilities', () => {
  it('limits concurrent photo fetches and reports completed files', async () => {
    let active = 0;
    let maxActive = 0;
    vi.stubGlobal('fetch', vi.fn(async () => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      await new Promise((resolve) => setTimeout(resolve, 0));
      active -= 1;
      return {
        ok: true,
        blob: async () => new Blob(['photo'], { type: 'image/jpeg' }),
      } as Response;
    }));
    const completed: number[] = [];

    const files = await prepareFiles(sources(8), undefined, (count) => completed.push(count));

    expect(files).toHaveLength(8);
    expect(files.map((file) => file.name)).toEqual(sources(8).map((source) => source.fileName));
    expect(maxActive).toBeLessThanOrEqual(MAX_CONCURRENT_DOWNLOAD_FETCHES);
    expect(completed).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it('treats a 400 InvalidJWT response as an expired signed URL', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: false,
      status: 400,
      json: async () => ({
        statusCode: '400',
        error: 'InvalidJWT',
        message: '"exp" claim timestamp check failed',
      }),
    }) as unknown as Response));

    await expect(prepareFiles(sources(1))).rejects.toBeInstanceOf(ExpiredPhotoDownloadUrlError);
  });

  it('keeps other 400 responses as ordinary download errors', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: false,
      status: 400,
      json: async () => ({ error: 'BadRequest', code: 'InvalidInput' }),
    }) as Response));

    await expect(prepareFiles(sources(1))).rejects.toMatchObject({
      name: 'Error',
      message: expect.stringContaining('HTTP 400'),
    });
  });

  it('keeps an unreadable 400 response as an ordinary HTTP error', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: false,
      status: 400,
      json: async () => { throw new SyntaxError('Invalid JSON'); },
    }) as unknown as Response));

    await expect(prepareFiles(sources(1))).rejects.toMatchObject({
      name: 'Error',
      message: expect.stringContaining('HTTP 400'),
    });
  });

  it('returns cancellation when the user dismisses the share sheet', async () => {
    vi.stubGlobal('window', { isSecureContext: true, setTimeout });
    vi.stubGlobal('navigator', {
      canShare: () => true,
      share: () => Promise.reject(new DOMException('Dismissed', 'AbortError')),
    });

    await expect(savePreparedFiles([new File(['photo'], 'photo.jpg', { type: 'image/jpeg' })]))
      .resolves.toBe('cancelled');
  });

  it('downloads a ZIP containing every file when native file sharing is unavailable', async () => {
    vi.stubGlobal('window', { isSecureContext: true, setTimeout });
    vi.stubGlobal('navigator', { canShare: () => false });
    let downloadedBlob: Blob | undefined;
    let downloadedName = '';
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      downloadedBlob = blob as Blob;
      return 'blob:photo-archive';
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function click(this: HTMLAnchorElement) {
      downloadedName = this.download;
    });
    const files = [
      new File(['one'], 'one.jpg', { type: 'image/jpeg' }),
      new File(['two'], 'two.jpg', { type: 'image/jpeg' }),
    ];

    await expect(savePreparedFiles(files)).resolves.toBe('zipped');
    expect(downloadedName).toMatch(/^ichie_\d{8}\.zip$/);
    expect(downloadedBlob).toBeDefined();
    const bytes = new Uint8Array(await (downloadedBlob as Blob).arrayBuffer());
    const view = new DataView(bytes.buffer);
    const names: string[] = [];
    const contents: string[] = [];
    let offset = 0;
    while (view.getUint32(offset, true) === 0x04034b50) {
      const nameLength = view.getUint16(offset + 26, true);
      const extraLength = view.getUint16(offset + 28, true);
      const dataLength = view.getUint32(offset + 18, true);
      names.push(new TextDecoder().decode(bytes.slice(offset + 30, offset + 30 + nameLength)));
      const dataStart = offset + 30 + nameLength + extraLength;
      contents.push(new TextDecoder().decode(bytes.slice(dataStart, dataStart + dataLength)));
      offset = dataStart + dataLength;
    }
    expect(names).toEqual(['one.jpg', 'two.jpg']);
    expect(contents).toEqual(['one', 'two']);
  });
});
