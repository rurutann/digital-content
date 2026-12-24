import { useCallback, useEffect, useState } from 'react';
import { fetchPhotos } from '../api';
import type { Photo, PhotoListState } from '../types';

export function usePhotos(roomId: string) {
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [photosRoomId, setPhotosRoomId] = useState(roomId);
  const [state, setState] = useState<PhotoListState>('idle');
  const [stateRoomId, setStateRoomId] = useState(roomId);
  const [error, setError] = useState<Error | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const reload = useCallback(() => setRefreshKey((key) => key + 1), []);

  useEffect(() => {
    let active = true;
    setPhotos([]);
    setPhotosRoomId(roomId);
    setState('loading');
    setStateRoomId(roomId);
    setError(null);

    fetchPhotos(roomId)
      .then((nextPhotos) => {
        if (!active) return;
        setPhotos(nextPhotos);
        setState('success');
      })
      .catch((cause: unknown) => {
        if (!active) return;
        setError(cause instanceof Error ? cause : new Error('写真一覧を取得できませんでした。'));
        setState('error');
      });

    return () => { active = false; };
  }, [roomId, refreshKey]);

  return {
    photos: photosRoomId === roomId ? photos : [],
    state: stateRoomId === roomId ? state : 'loading',
    isLoading: stateRoomId !== roomId || state === 'idle' || state === 'loading',
    error: stateRoomId === roomId ? error : null,
    reload,
  };
}
