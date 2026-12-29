import { useCallback, useEffect, useRef, useState } from 'react';
import { requestPhotoDownloadUrls } from '../api';
import {
  ExpiredPhotoDownloadUrlError,
  prepareFiles,
  savePreparedFiles,
  type SaveFilesResult,
} from '../utils/download';

export type PhotoDownloadStatus = 'idle' | 'preparing' | 'ready' | 'saving' | 'complete' | 'cancelled' | 'error';

export type PhotoDownloadProgress = {
  status: PhotoDownloadStatus;
  completed: number;
  total: number;
  error: Error | null;
};

export type PreparePhotoDownloadResult = 'ready' | 'cancelled';

const initialProgress: PhotoDownloadProgress = {
  status: 'idle',
  completed: 0,
  total: 0,
  error: null,
};

function isAbortError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'name' in error && error.name === 'AbortError';
}

/**
 * Prepares files first, then exposes savePrepared for a fresh user click.
 * This keeps Web Share API inside the browser's user activation window.
 */
export function usePhotoDownload(roomId: string) {
  const [progress, setProgress] = useState<PhotoDownloadProgress>(initialProgress);
  const [preparedFiles, setPreparedFiles] = useState<File[] | null>(null);
  const controllerRef = useRef<AbortController | null>(null);
  const operationIdRef = useRef(0);
  const saveInProgressRef = useRef(false);

  useEffect(() => {
    controllerRef.current?.abort();
    operationIdRef.current += 1;
    setPreparedFiles(null);
    setProgress(initialProgress);
    return () => {
      controllerRef.current?.abort();
      operationIdRef.current += 1;
    };
  }, [roomId]);

  const prepare = useCallback(async (photoIds: readonly string[]): Promise<PreparePhotoDownloadResult> => {
    if (saveInProgressRef.current) throw new Error('写真を保存しています。');
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    const operationId = operationIdRef.current + 1;
    operationIdRef.current = operationId;
    let completed = 0;
    setPreparedFiles(null);
    setProgress({ status: 'preparing', completed: 0, total: photoIds.length, error: null });

    try {
      const sources = await requestPhotoDownloadUrls(roomId, photoIds);
      if (operationId !== operationIdRef.current) return 'cancelled';
      if (controller.signal.aborted) {
        setProgress({ status: 'cancelled', completed: 0, total: photoIds.length, error: null });
        return 'cancelled';
      }

      const reportProgress = (finished: number, total: number) => {
        completed = finished;
        if (operationId === operationIdRef.current) {
          setProgress({ status: 'preparing', completed: finished, total, error: null });
        }
      };
      let files: File[];
      try {
        files = await prepareFiles(sources, controller.signal, reportProgress);
      } catch (cause) {
        if (!(cause instanceof ExpiredPhotoDownloadUrlError) || controller.signal.aborted) throw cause;
        const refreshedSources = await requestPhotoDownloadUrls(roomId, photoIds);
        if (controller.signal.aborted || operationId !== operationIdRef.current) return 'cancelled';
        completed = 0;
        setProgress({ status: 'preparing', completed: 0, total: photoIds.length, error: null });
        files = await prepareFiles(refreshedSources, controller.signal, reportProgress);
      }
      if (operationId !== operationIdRef.current) return 'cancelled';
      if (controller.signal.aborted) {
        setProgress({ status: 'cancelled', completed, total: photoIds.length, error: null });
        setPreparedFiles(null);
        return 'cancelled';
      }

      setPreparedFiles(files);
      setProgress({ status: 'ready', completed: files.length, total: files.length, error: null });
      return 'ready';
    } catch (cause) {
      if (operationId !== operationIdRef.current) return 'cancelled';
      if (controller.signal.aborted || isAbortError(cause)) {
        setPreparedFiles(null);
        setProgress({ status: 'cancelled', completed, total: photoIds.length, error: null });
        return 'cancelled';
      }

      const error = cause instanceof Error ? cause : new Error('写真を準備できませんでした。');
      setProgress((current) => ({ ...current, status: 'error', error }));
      throw error;
    } finally {
      if (operationId === operationIdRef.current) controllerRef.current = null;
    }
  }, [roomId]);

  const savePrepared = useCallback(async (): Promise<SaveFilesResult> => {
    if (!preparedFiles?.length) throw new Error('保存する写真が準備されていません。');
    if (saveInProgressRef.current) throw new Error('写真を保存しています。');
    const operationId = operationIdRef.current;
    saveInProgressRef.current = true;
    setProgress((current) => ({ ...current, status: 'saving', error: null }));
    try {
      const result = await savePreparedFiles(preparedFiles);
      if (operationId !== operationIdRef.current) return result;
      if (result === 'cancelled') {
        setPreparedFiles(null);
        setProgress((current) => ({ ...current, status: 'cancelled', error: null }));
      } else {
        setPreparedFiles(null);
        setProgress((current) => ({ ...current, status: 'complete', error: null }));
      }
      return result;
    } catch (cause) {
      const error = cause instanceof Error ? cause : new Error('写真を保存できませんでした。');
      if (operationId === operationIdRef.current) {
        setProgress((current) => ({ ...current, status: 'error', error }));
      }
      throw error;
    } finally {
      saveInProgressRef.current = false;
    }
  }, [preparedFiles]);

  const cancel = useCallback(() => {
    if (controllerRef.current) {
      controllerRef.current.abort();
      return;
    }
    if (preparedFiles && progress.status !== 'saving') {
      setPreparedFiles(null);
      setProgress((current) => ({ ...current, status: 'cancelled', error: null }));
    }
  }, [preparedFiles, progress.status]);

  return {
    progress,
    isPrepared: preparedFiles !== null,
    prepare,
    savePrepared,
    cancel,
  };
}
