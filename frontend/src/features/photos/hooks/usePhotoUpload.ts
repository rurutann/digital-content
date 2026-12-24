import { useCallback, useRef, useState } from 'react';
import { getPhotoApiErrorCode, uploadPhoto } from '../api';
import type { PhotoUploadItem } from '../types';

export function usePhotoUpload(roomId: string, onUploaded?: () => void) {
  const [items, setItems] = useState<PhotoUploadItem[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const activeBatches = useRef(0);

  const runBatch = useCallback(async (batch: PhotoUploadItem[]) => {
    if (batch.length === 0) return;
    const batchIds = new Set(batch.map((item) => item.id));
    setItems((current) => current.map((item) => batchIds.has(item.id)
      ? { ...item, status: 'uploading', errorCode: undefined }
      : item));
    activeBatches.current += 1;
    setIsUploading(true);

    let hasSuccess = false;
    try {
      await Promise.all(batch.map(async (item) => {
        try {
          await uploadPhoto(roomId, item.file, item.photoId);
          hasSuccess = true;
          setItems((current) => current.map((entry) => entry.id === item.id
            ? { ...entry, status: 'succeeded', errorCode: undefined }
            : entry));
        } catch (error) {
          setItems((current) => current.map((entry) => entry.id === item.id
            ? { ...entry, status: 'failed', errorCode: getPhotoApiErrorCode(error) }
            : entry));
        }
      }));
    } finally {
      activeBatches.current -= 1;
      setIsUploading(activeBatches.current > 0);
      if (hasSuccess) onUploaded?.();
    }
  }, [onUploaded, roomId]);

  const uploadFiles = useCallback((files: File[]) => {
    const batch: PhotoUploadItem[] = files.map((file) => ({
      id: globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`,
      photoId: globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`,
      file,
      status: 'uploading',
    }));
    setItems((current) => [...batch, ...current]);
    return runBatch(batch);
  }, [runBatch]);

  const retryFailed = useCallback(() => {
    return runBatch(items.filter((item) => item.status === 'failed'));
  }, [items, runBatch]);

  const clearCompleted = useCallback(() => {
    setItems((current) => current.filter((item) => item.status !== 'succeeded'));
  }, []);

  return { items, isUploading, uploadFiles, retryFailed, clearCompleted };
}
