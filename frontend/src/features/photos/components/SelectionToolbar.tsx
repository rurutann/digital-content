import { useRef, useState } from 'react';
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
  } = usePhotoSelection();
  const [isActionInProgress, setIsActionInProgress] = useState(false);
  const actionInProgress = useRef(false);

  const runAction = async (action: (ids: readonly string[]) => void | Promise<void>) => {
    if (actionInProgress.current) return;
    actionInProgress.current = true;
    setIsActionInProgress(true);
    try {
      await action([...selectedIds]);
    } catch {
      // エラーは呼び出し側で表示する。
    } finally {
      actionInProgress.current = false;
      setIsActionInProgress(false);
    }
  };

  if (!isSelectionMode) {
    return (
      <button type="button" onClick={() => startSelection()} disabled={photoIds.length === 0}>
        選択
      </button>
    );
  }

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
        onClick={() => { void runAction(onSaveSelected); }}
        disabled={selectedCount === 0 || isActionInProgress}
      >
        保存
      </button>
      <button
        type="button"
        onClick={() => { void runAction(onDeleteSelected); }}
        disabled={selectedCount === 0 || isActionInProgress}
      >
        削除
      </button>
      <button type="button" onClick={endSelection}>
        選択終了
      </button>
    </div>
  );
}
