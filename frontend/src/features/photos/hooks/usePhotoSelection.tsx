import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';

type SelectionState = {
  roomId: string;
  ids: ReadonlySet<string>;
  active: boolean;
};

type PhotoSelectionContextValue = {
  selectedIds: ReadonlySet<string>;
  selectedCount: number;
  isSelectionMode: boolean;
  startSelection: (photoId?: string) => void;
  endSelection: () => void;
  togglePhoto: (photoId: string) => void;
  selectAll: (photoIds: readonly string[]) => void;
  clearSelection: () => void;
  removeUnavailable: (photoIds: readonly string[]) => void;
};

const PhotoSelectionContext = createContext<PhotoSelectionContextValue | null>(null);

type PhotoSelectionProviderProps = {
  roomId: string;
  children: ReactNode;
};

export function PhotoSelectionProvider({ roomId, children }: PhotoSelectionProviderProps) {
  const [state, setState] = useState<SelectionState>(() => ({
    roomId,
    ids: new Set(),
    active: false,
  }));

  const currentIds = state.roomId === roomId ? state.ids : new Set<string>();
  const isSelectionMode = state.roomId === roomId && state.active;

  useEffect(() => {
    if (state.roomId !== roomId) {
      setState({ roomId, ids: new Set(), active: false });
    }
  }, [roomId, state.roomId]);

  const startSelection = useCallback((photoId?: string) => {
    setState((current) => {
      const ids = current.roomId === roomId ? new Set(current.ids) : new Set<string>();
      if (photoId) ids.add(photoId);
      return { roomId, ids, active: true };
    });
  }, [roomId]);

  const endSelection = useCallback(() => {
    setState({ roomId, ids: new Set(), active: false });
  }, [roomId]);

  const togglePhoto = useCallback((photoId: string) => {
    setState((current) => {
      const ids = current.roomId === roomId ? new Set(current.ids) : new Set<string>();
      if (ids.has(photoId)) ids.delete(photoId);
      else ids.add(photoId);
      return { roomId, ids, active: true };
    });
  }, [roomId]);

  const selectAll = useCallback((photoIds: readonly string[]) => {
    setState((current) => ({
      roomId,
      ids: new Set(photoIds),
      active: photoIds.length > 0 || (current.roomId === roomId && current.active),
    }));
  }, [roomId]);

  const clearSelection = useCallback(() => {
    setState((current) => ({
      roomId,
      ids: new Set(),
      active: current.roomId === roomId && current.active,
    }));
  }, [roomId]);

  const removeUnavailable = useCallback((photoIds: readonly string[]) => {
    const available = new Set(photoIds);
    setState((current) => {
      if (current.roomId !== roomId) return { roomId, ids: new Set(), active: false };
      const ids = new Set([...current.ids].filter((id) => available.has(id)));
      if (ids.size === current.ids.size) return current;
      return { roomId, ids, active: current.active };
    });
  }, [roomId]);

  const value = useMemo<PhotoSelectionContextValue>(() => ({
    selectedIds: currentIds,
    selectedCount: currentIds.size,
    isSelectionMode,
    startSelection,
    endSelection,
    togglePhoto,
    selectAll,
    clearSelection,
    removeUnavailable,
  }), [currentIds, isSelectionMode, startSelection, endSelection, togglePhoto, selectAll, clearSelection, removeUnavailable]);

  return <PhotoSelectionContext.Provider value={value}>{children}</PhotoSelectionContext.Provider>;
}

/**
 * Pass availablePhotoIds only after a successful list load. Keep it undefined while loading
 * or after an error so a temporary empty list does not clear the shared selection.
 */
export function usePhotoSelection(availablePhotoIds?: readonly string[]): PhotoSelectionContextValue {
  const selection = useContext(PhotoSelectionContext);
  const removeUnavailable = selection?.removeUnavailable;
  const photoIds = availablePhotoIds?.join('\u0000');
  useEffect(() => {
    if (removeUnavailable && availablePhotoIds) removeUnavailable(availablePhotoIds);
  }, [photoIds, removeUnavailable]);

  if (!selection) {
    throw new Error('usePhotoSelection must be used within PhotoSelectionProvider');
  }

  return selection;
}
