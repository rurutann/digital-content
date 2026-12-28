import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  requestPhotoDownloadUrls,
  prepareFiles,
  savePreparedFiles,
  ExpiredPhotoDownloadUrlError,
} = vi.hoisted(() => ({
  requestPhotoDownloadUrls: vi.fn(),
  prepareFiles: vi.fn(),
  savePreparedFiles: vi.fn(),
  ExpiredPhotoDownloadUrlError: class extends Error {},
}));

// The frontend and root each have a React install. Share the root instance used by Testing Library.
vi.mock('react', async () => vi.importActual('../../../../../node_modules/react/index.js'));
vi.mock('../api', () => ({ requestPhotoDownloadUrls }));
vi.mock('../utils/download', () => ({
  ExpiredPhotoDownloadUrlError,
  prepareFiles,
  savePreparedFiles,
}));

import { usePhotoDownload } from './usePhotoDownload';

function files(count: number) {
  return Array.from({ length: count }, (_, index) => new File([String(index)], `photo-${index}.jpg`, {
    type: 'image/jpeg',
  }));
}

describe('usePhotoDownload', () => {
  beforeEach(() => {
    requestPhotoDownloadUrls.mockReset();
    prepareFiles.mockReset();
    savePreparedFiles.mockReset();
  });

  it('requests URLs for the selected photos and reports preparation progress', async () => {
    requestPhotoDownloadUrls.mockResolvedValue([
      { url: '/one', fileName: 'one.jpg' },
      { url: '/two', fileName: 'two.jpg' },
    ]);
    prepareFiles.mockImplementation(async (_sources, _signal, onProgress) => {
      onProgress?.(1, 2);
      onProgress?.(2, 2);
      return files(2);
    });
    const { result } = renderHook(() => usePhotoDownload('room-1'));

    await act(async () => {
      await expect(result.current.prepare(['photo-1', 'photo-2'])).resolves.toBe('ready');
    });

    expect(requestPhotoDownloadUrls).toHaveBeenCalledWith('room-1', ['photo-1', 'photo-2']);
    expect(result.current.isPrepared).toBe(true);
    expect(result.current.progress).toEqual({ status: 'ready', completed: 2, total: 2, error: null });
  });

  it('treats a preparation abort as cancellation and passes an AbortSignal', async () => {
    requestPhotoDownloadUrls.mockResolvedValue([{ url: '/one', fileName: 'one.jpg' }]);
    let signal: AbortSignal | undefined;
    prepareFiles.mockImplementation((_sources, receivedSignal) => new Promise((_resolve, reject) => {
      signal = receivedSignal;
      receivedSignal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
    }));
    const { result } = renderHook(() => usePhotoDownload('room-1'));
    let preparation!: Promise<string>;

    act(() => { preparation = result.current.prepare(['photo-1']); });
    await act(async () => {
      await vi.waitFor(() => expect(signal).toBeDefined());
      result.current.cancel();
      await expect(preparation).resolves.toBe('cancelled');
    });

    expect(signal?.aborted).toBe(true);
    expect(result.current.progress.status).toBe('cancelled');
  });

  it('requests fresh signed URLs once when an old URL expires during preparation', async () => {
    requestPhotoDownloadUrls
      .mockResolvedValueOnce([{ url: '/expired', fileName: 'photo.jpg' }])
      .mockResolvedValueOnce([{ url: '/fresh', fileName: 'photo.jpg' }]);
    prepareFiles
      .mockRejectedValueOnce(new ExpiredPhotoDownloadUrlError('expired'))
      .mockResolvedValueOnce(files(1));
    const { result } = renderHook(() => usePhotoDownload('room-1'));

    await act(async () => {
      await expect(result.current.prepare(['photo-1'])).resolves.toBe('ready');
    });

    expect(requestPhotoDownloadUrls).toHaveBeenCalledTimes(2);
    expect(requestPhotoDownloadUrls).toHaveBeenNthCalledWith(2, 'room-1', ['photo-1']);
    expect(prepareFiles).toHaveBeenNthCalledWith(2, [{ url: '/fresh', fileName: 'photo.jpg' }], expect.any(AbortSignal), expect.any(Function));
  });

  it('reports a cancelled share without treating it as an error', async () => {
    requestPhotoDownloadUrls.mockResolvedValue([{ url: '/one', fileName: 'one.jpg' }]);
    prepareFiles.mockResolvedValue(files(1));
    savePreparedFiles.mockResolvedValue('cancelled');
    const { result } = renderHook(() => usePhotoDownload('room-1'));
    await act(async () => { await result.current.prepare(['photo-1']); });

    await act(async () => {
      await expect(result.current.savePrepared()).resolves.toBe('cancelled');
    });

    expect(result.current.progress.status).toBe('cancelled');
    expect(result.current.progress.error).toBeNull();
  });

  it('resets prepared files when the room changes', async () => {
    requestPhotoDownloadUrls.mockResolvedValue([{ url: '/one', fileName: 'one.jpg' }]);
    prepareFiles.mockResolvedValue(files(1));
    const { result, rerender } = renderHook(({ roomId }) => usePhotoDownload(roomId), {
      initialProps: { roomId: 'room-1' },
    });
    await act(async () => { await result.current.prepare(['photo-1']); });
    expect(result.current.isPrepared).toBe(true);

    rerender({ roomId: 'room-2' });

    expect(result.current.isPrepared).toBe(false);
    expect(result.current.progress.status).toBe('idle');
  });
});
