import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { getSession, invoke } = vi.hoisted(() => ({
  getSession: vi.fn(),
  invoke: vi.fn(),
}));

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    auth: { getSession },
    functions: { invoke },
  }),
}));

import { MAX_PHOTOS_PER_DOWNLOAD, requestPhotoDownloadUrls } from './api';

beforeEach(() => {
  vi.stubEnv('VITE_SUPABASE_URL', 'https://example.supabase.co');
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'test-anon-key');
  getSession.mockReset().mockResolvedValue({ data: { session: {} }, error: null });
  invoke.mockReset();
});

afterEach(() => vi.unstubAllEnvs());

describe('requestPhotoDownloadUrls', () => {
  it('calls K03 and returns items in the requested photo order with server file names', async () => {
    invoke.mockResolvedValue({
      data: {
        items: [
          { photo_id: 'photo-2', url: 'https://signed/two', file_name: 'two.jpg', expires_at: 'later' },
          { photo_id: 'photo-1', url: 'https://signed/one', file_name: 'one.png', expires_at: 'later' },
        ],
      },
      error: null,
    });

    const result = await requestPhotoDownloadUrls('room-1', ['photo-1', 'photo-2']);

    expect(invoke).toHaveBeenCalledWith('download-photos', {
      body: { room_id: 'room-1', photo_ids: ['photo-1', 'photo-2'] },
    });
    expect(result).toEqual([
      { url: 'https://signed/one', fileName: 'one.png' },
      { url: 'https://signed/two', fileName: 'two.jpg' },
    ]);
  });

  it('rejects a response that does not include every requested photo', async () => {
    invoke.mockResolvedValue({
      data: { items: [{ photo_id: 'photo-1', url: 'https://signed/one', file_name: 'one.jpg' }] },
      error: null,
    });

    await expect(requestPhotoDownloadUrls('room-1', ['photo-1', 'photo-2']))
      .rejects.toMatchObject({ code: 'INTERNAL_ERROR' });
  });

  it('enforces K03’s provisional 50-photo limit before calling the function', async () => {
    const photoIds = Array.from({ length: MAX_PHOTOS_PER_DOWNLOAD + 1 }, (_, index) => `photo-${index}`);

    await expect(requestPhotoDownloadUrls('room-1', photoIds))
      .rejects.toMatchObject({ code: 'PHOTO_NOT_FOUND', message: expect.stringContaining('暫定上限') });

    expect(invoke).not.toHaveBeenCalled();
  });
});
