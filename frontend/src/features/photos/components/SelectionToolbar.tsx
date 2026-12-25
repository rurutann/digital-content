import { usePhotoSelection } from '../hooks/usePhotoSelection';

type SelectionToolbarProps = {
  photoIds: readonly string[];
  onDeleteSelected: (photoIds: readonly string[]) => void | Promise<void>;
  onSaveSelected: (photoIds: readonly string[]) => void | Promise<void>;
};

export function SelectionToolbar({ photoIds, onDeleteSelected, onSaveSelected }: SelectionToolbarProps) {
  const {
    selectedIds,
    selectedCount,
    isSelectionMode,
    startSelection,
    endSelection,
    selectAll,
    clearSelection,
  } = usePhotoSelection(photoIds);

  if (!isSelectionMode) {
    return (
      <button type="button" onClick={() => startSelection()} disabled={photoIds.length === 0}>
        選択
      </button>
    );
  }

  const selectedPhotoIds = [...selectedIds];

  return (
    <div role="toolbar" aria-label="写真の選択操作">
      <span aria-live="polite">{selectedCount}件選択中</span>
      <button type="button" onClick={() => selectAll(photoIds)} disabled={selectedCount === photoIds.length}>
        すべて選択
      </button>
      <button type="button" onClick={clearSelection} disabled={selectedCount === 0}>
        選択解除
      </button>
      <button
        type="button"
        onClick={() => { void onSaveSelected(selectedPhotoIds); }}
        disabled={selectedCount === 0}
      >
        保存
      </button>
      <button
        type="button"
        onClick={() => { void onDeleteSelected(selectedPhotoIds); }}
        disabled={selectedCount === 0}
      >
        削除
      </button>
      <button type="button" onClick={endSelection}>
        選択終了
      </button>
    </div>
  );
}
