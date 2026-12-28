import { useState } from 'react'
import { usePhotoDownload } from '../hooks/usePhotoDownload'
import { usePhotoSelection } from '../hooks/usePhotoSelection'
import PhotoDownloadFeedback from './PhotoDownloadFeedback'

type SelectionToolbarProps = {
  roomId?: string
  photoIds: readonly string[]
  onDeleteSelected?: (photoIds: readonly string[]) => void | Promise<void>
  onSaveSelected?: (photoIds: readonly string[]) => void | Promise<void>
}

function resultMessage(result: Awaited<ReturnType<ReturnType<typeof usePhotoDownload>['savePrepared']>>) {
  if (result === 'shared') return '共有シートを開きました。'
  if (result === 'downloaded') return '写真を保存しました。'
  if (result === 'zipped') return 'ZIPファイルを保存しました。'
  return ''
}

export function SelectionToolbar({ roomId = '', photoIds, onDeleteSelected, onSaveSelected }: SelectionToolbarProps) {
  const selection = usePhotoSelection(photoIds)
  const download = usePhotoDownload(roomId)
  const [preparedIdsKey, setPreparedIdsKey] = useState('')
  const [notice, setNotice] = useState('')
  const [isLegacyActionPending, setIsLegacyActionPending] = useState(false)
  const selectionKey = [...selection.selectedIds].sort().join('\u0000')
  const isPrepared = download.isPrepared && selectionKey !== '' && preparedIdsKey === selectionKey
  const isBusy = download.progress.status === 'preparing' || download.progress.status === 'saving'

  async function runLegacyAction(action: SelectionToolbarProps['onSaveSelected']) {
    if (!action || isLegacyActionPending) return
    setIsLegacyActionPending(true)
    try {
      await action([...selection.selectedIds])
    } catch {
      // The callback owns its error presentation.
    } finally {
      setIsLegacyActionPending(false)
    }
  }

  async function prepareSelected() {
    if (selection.selectedCount === 0 || isBusy) return
    setPreparedIdsKey('')
    setNotice('')
    try {
      const result = await download.prepare([...selection.selectedIds])
      if (result === 'ready') setPreparedIdsKey(selectionKey)
    } catch {
      // The hook exposes the error through progress for the feedback modal.
    }
  }

  async function savePrepared() {
    if (!isPrepared || isBusy) return
    try {
      const result = await download.savePrepared()
      setNotice(resultMessage(result))
      setPreparedIdsKey('')
    } catch {
      // The hook exposes the error through progress for the feedback modal.
    }
  }

  if (!selection.isSelectionMode) {
    return <div className="selection-toolbar selection-toolbar--idle">
      <button className="button button--secondary" type="button" onClick={() => selection.startSelection()} disabled={photoIds.length === 0}>選択</button>
    </div>
  }

  return <>
    <div className="selection-toolbar" role="toolbar" aria-label="写真の選択操作">
      <span className="selection-toolbar__count" aria-live="polite">{selection.selectedCount}枚選択中</span>
      <button type="button" onClick={() => { setPreparedIdsKey(''); setNotice(''); selection.selectAll(photoIds) }} disabled={selection.selectedCount === photoIds.length}>すべて選択</button>
      <button type="button" onClick={() => { setPreparedIdsKey(''); setNotice(''); selection.clearSelection() }} disabled={selection.selectedCount === 0}>選択解除</button>
      {onSaveSelected
        ? <button className="selection-toolbar__save" type="button" onClick={() => { void runLegacyAction(onSaveSelected) }} disabled={selection.selectedCount === 0 || isLegacyActionPending}>保存</button>
        : isPrepared
        ? <button className="selection-toolbar__save" type="button" onClick={() => { void savePrepared() }} disabled={isBusy}>選択した写真を保存</button>
        : <button className="selection-toolbar__save" type="button" onClick={() => { void prepareSelected() }} disabled={selection.selectedCount === 0 || isBusy}>保存の準備</button>}
      {onDeleteSelected && <button type="button" onClick={() => { void runLegacyAction(onDeleteSelected) }} disabled={selection.selectedCount === 0 || isLegacyActionPending}>削除</button>}
      <button type="button" onClick={() => { download.cancel(); selection.endSelection(); setPreparedIdsKey(''); setNotice('') }} disabled={isBusy || isLegacyActionPending}>選択終了</button>
    </div>
    {notice && <p className="photo-state photo-state--notice" role="status">{notice}</p>}
    <PhotoDownloadFeedback progress={download.progress} cancel={download.cancel} />
  </>
}
