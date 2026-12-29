import { useState } from 'react'
import Modal from '../../../components/Modal'
import type { PhotoDownloadProgress } from '../hooks/usePhotoDownload'

type Props = {
  progress: PhotoDownloadProgress
  cancel: () => void
}

export default function PhotoDownloadFeedback({ progress, cancel }: Props) {
  const [dismissedError, setDismissedError] = useState<Error | null>(null)

  if (progress.status === 'preparing' || progress.status === 'saving') {
    const title = progress.status === 'preparing' ? '写真を準備しています' : '写真を保存しています'
    const percent = progress.total > 0 ? Math.round((progress.completed / progress.total) * 100) : 0
    return (
      <Modal title={title} onClose={cancel}>
        <p className="download-progress" role="status">{progress.completed} / {progress.total}枚</p>
        <div className="download-progress__track"><span style={{ width: `${percent}%` }} /></div>
        <button className="button button--secondary" type="button" onClick={cancel}>キャンセル</button>
      </Modal>
    )
  }

  if (progress.status === 'error' && progress.error && dismissedError !== progress.error) {
    return (
      <Modal title="保存できませんでした" onClose={() => setDismissedError(progress.error)}>
        <p role="alert">{progress.error.message}</p>
        <button className="button button--secondary" type="button" onClick={() => setDismissedError(progress.error)}>閉じる</button>
      </Modal>
    )
  }

  return null
}
