import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import type { PropsWithChildren } from 'react';
import { describe, expect, it, vi } from 'vitest';

// The frontend and root each have a React install. Share the root instance used by Testing Library.
vi.mock('react', async () => vi.importActual('../../../../../node_modules/react/index.js'));

import { PhotoSelectionProvider, usePhotoSelection } from './usePhotoSelection';
import { SelectionToolbar } from '../components/SelectionToolbar';

function renderSelection(availablePhotoIds?: readonly string[]) {
  return renderHook(() => usePhotoSelection(availablePhotoIds), {
    wrapper: ({ children }: PropsWithChildren) => (
      <PhotoSelectionProvider roomId="room-1">{children}</PhotoSelectionProvider>
    ),
  });
}

describe('usePhotoSelection', () => {
  it('starts and ends selection mode, clearing selected photos on end', () => {
    const { result } = renderSelection();

    act(() => result.current.startSelection());
    expect(result.current.isSelectionMode).toBe(true);
    expect(result.current.selectedCount).toBe(0);

    act(() => result.current.startSelection('photo-1'));
    expect(result.current.selectedIds.has('photo-1')).toBe(true);

    act(() => result.current.endSelection());
    expect(result.current.isSelectionMode).toBe(false);
    expect(result.current.selectedCount).toBe(0);
  });

  it('toggles one photo in and out of the selection', () => {
    const { result } = renderSelection();

    act(() => result.current.togglePhoto('photo-1'));
    expect(result.current.selectedIds.has('photo-1')).toBe(true);
    expect(result.current.selectedCount).toBe(1);
    expect(result.current.isSelectionMode).toBe(true);

    act(() => result.current.togglePhoto('photo-1'));
    expect(result.current.selectedIds.has('photo-1')).toBe(false);
    expect(result.current.selectedCount).toBe(0);
    expect(result.current.isSelectionMode).toBe(true);
  });

  it('selects all and clears selection without leaving selection mode', () => {
    const { result } = renderSelection();

    act(() => result.current.startSelection());
    act(() => result.current.selectAll(['photo-1', 'photo-2', 'photo-3']));
    expect(result.current.selectedCount).toBe(3);

    act(() => result.current.clearSelection());
    expect(result.current.selectedCount).toBe(0);
    expect(result.current.isSelectionMode).toBe(true);
  });

  it('removes IDs that disappear from a successfully loaded list', async () => {
    const { result, rerender } = renderHook(
      ({ availablePhotoIds }: { availablePhotoIds?: readonly string[] }) => usePhotoSelection(availablePhotoIds),
      {
        initialProps: { availablePhotoIds: undefined as readonly string[] | undefined },
        wrapper: ({ children }: PropsWithChildren) => (
          <PhotoSelectionProvider roomId="room-1">{children}</PhotoSelectionProvider>
        ),
      },
    );
    act(() => result.current.selectAll(['photo-1', 'photo-2']));

    rerender({ availablePhotoIds: ['photo-2'] });
    await waitFor(() => expect([...result.current.selectedIds]).toEqual(['photo-2']));
  });

  it('keeps selection while the list IDs are undefined during a reload', async () => {
    const { result, rerender } = renderHook(
      ({ availablePhotoIds }: { availablePhotoIds?: readonly string[] }) => usePhotoSelection(availablePhotoIds),
      {
        initialProps: { availablePhotoIds: ['photo-1', 'photo-2'] as readonly string[] | undefined },
        wrapper: ({ children }: PropsWithChildren) => (
          <PhotoSelectionProvider roomId="room-1">{children}</PhotoSelectionProvider>
        ),
      },
    );
    act(() => result.current.selectAll(['photo-1', 'photo-2']));

    rerender({ availablePhotoIds: undefined });
    expect(result.current.selectedCount).toBe(2);
    expect([...result.current.selectedIds]).toEqual(['photo-1', 'photo-2']);
  });

  it('resets selection when the room changes', async () => {
    let roomId = 'room-1';
    const wrapper = ({ children }: PropsWithChildren) => (
      <PhotoSelectionProvider roomId={roomId}>{children}</PhotoSelectionProvider>
    );
    const { result, rerender } = renderHook(() => usePhotoSelection(), { wrapper });
    act(() => result.current.selectAll(['photo-1']));

    roomId = 'room-2';
    rerender();

    await waitFor(() => {
      expect(result.current.isSelectionMode).toBe(false);
      expect(result.current.selectedCount).toBe(0);
    });
  });

  it('throws when used outside PhotoSelectionProvider', () => {
    expect(() => renderHook(() => usePhotoSelection())).toThrow(
      'usePhotoSelection must be used within PhotoSelectionProvider',
    );
  });

  it('disables save and delete while an action is pending and re-enables them after rejection', async () => {
    let resolveSave!: () => void;
    const savePromise = new Promise<void>((resolve) => { resolveSave = resolve; });
    const onSaveSelected = vi.fn(() => savePromise);
    const onDeleteSelected = vi.fn().mockRejectedValue(new Error('delete failed'));
    render(
      <PhotoSelectionProvider roomId="room-1">
        <SelectionToolbar
          photoIds={['photo-1']}
          onSaveSelected={onSaveSelected}
          onDeleteSelected={onDeleteSelected}
        />
      </PhotoSelectionProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: '選択' }));
    fireEvent.click(screen.getByRole('button', { name: 'すべて選択' }));
    const saveButton = screen.getByRole('button', { name: '保存' });
    const deleteButton = screen.getByRole('button', { name: '削除' });
    fireEvent.click(saveButton);
    expect(saveButton).toBeDisabled();
    expect(deleteButton).toBeDisabled();

    await act(async () => { resolveSave(); await savePromise; });
    await waitFor(() => expect(saveButton).toBeEnabled());
    fireEvent.click(deleteButton);
    await waitFor(() => expect(deleteButton).toBeEnabled());
  });
});
