import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { uploadPhoto } = vi.hoisted(() => ({ uploadPhoto: vi.fn() }));
// The frontend and root each have a React install. Share the root instance used by Testing Library.
vi.mock('react', async () => vi.importActual('../../../../../node_modules/react/index.js'));
vi.mock('../api', () => ({
  uploadPhoto,
  getPhotoApiErrorCode: (error: unknown) => (
    typeof error === 'object' && error !== null && 'code' in error
      ? String(error.code)
      : 'INTERNAL_ERROR'
  ),
}));

import { MAX_CONCURRENT_PHOTO_UPLOADS, usePhotoUpload } from './usePhotoUpload';

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

function files(count: number) {
  return Array.from({ length: count }, (_, index) => new File([String(index)], `photo-${index}.jpg`, {
    type: 'image/jpeg',
  }));
}

describe('usePhotoUpload', () => {
  beforeEach(() => { uploadPhoto.mockReset(); });

  it('keeps concurrent uploads within the configured limit', async () => {
    const pending: Array<ReturnType<typeof deferred<void>>> = [];
    uploadPhoto.mockImplementation(() => {
      const request = deferred<void>();
      pending.push(request);
      return request.promise;
    });
    const { result } = renderHook(() => usePhotoUpload('room-1'));

    let batch!: Promise<void>;
    act(() => { batch = result.current.uploadFiles(files(8)); });
    await waitFor(() => expect(uploadPhoto).toHaveBeenCalledTimes(MAX_CONCURRENT_PHOTO_UPLOADS));
    expect(result.current.items.filter((item) => item.status === 'waiting')).toHaveLength(
      8 - MAX_CONCURRENT_PHOTO_UPLOADS,
    );

    let totalCalls = MAX_CONCURRENT_PHOTO_UPLOADS;
    while (totalCalls < 8) {
      const active = pending.splice(0);
      await act(async () => { active.forEach((request) => request.resolve()); });
      totalCalls = Math.min(8, totalCalls + active.length);
      await waitFor(() => expect(uploadPhoto).toHaveBeenCalledTimes(totalCalls));
    }
    await act(async () => { pending.splice(0).forEach((request) => request.resolve()); });
    await act(async () => batch);
    expect(result.current.items.every((item) => item.status === 'succeeded')).toBe(true);
  });

  it('retries only failed files with their original photoId', async () => {
    const failedPhotoIds = new Set<string>();
    uploadPhoto.mockImplementation((_roomId: string, file: File, photoId: string) => {
      if (file.name === 'photo-1.jpg' && !failedPhotoIds.has(photoId)) {
        failedPhotoIds.add(photoId);
        return Promise.reject(Object.assign(new Error('temporary failure'), { code: 'INTERNAL_ERROR' }));
      }
      return Promise.resolve({});
    });
    const { result } = renderHook(() => usePhotoUpload('room-1'));

    await act(async () => { await result.current.uploadFiles(files(3)); });
    expect(result.current.items.map((item) => item.status)).toEqual(['succeeded', 'failed', 'succeeded']);
    const originalPhotoId = result.current.items.find((item) => item.status === 'failed')?.photoId;
    const callCountBeforeRetry = uploadPhoto.mock.calls.length;

    await act(async () => { await result.current.retryFailed(); });

    expect(uploadPhoto).toHaveBeenCalledTimes(callCountBeforeRetry + 1);
    expect(uploadPhoto.mock.calls.at(-1)?.[2]).toBe(originalPhotoId);
    expect(result.current.items.map((item) => item.status)).toEqual(['succeeded', 'succeeded', 'succeeded']);
  });
});
