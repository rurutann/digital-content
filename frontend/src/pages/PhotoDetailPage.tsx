import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import LoadingIndicator from '../components/LoadingIndicator'
import { getPhotoApiErrorCode, getPhotoErrorMessage } from '../features/photos/api'
import PhotoDownloadFeedback from '../features/photos/components/PhotoDownloadFeedback'
import { PhotoViewer } from '../features/photos/components/PhotoViewer'
import { usePhotoDownload } from '../features/photos/hooks/usePhotoDownload'
import { usePhotoSelection } from '../features/photos/hooks/usePhotoSelection'
import { usePhotos } from '../features/photos/hooks/usePhotos'

function resultMessage(result: Awaited<ReturnType<ReturnType<typeof usePhotoDownload>['savePrepared']>>) {
  if (result === 'shared') return '共有シートを開きました。'
  if (result === 'downloaded') return '写真を保存しました。'
  if (result === 'zipped') return 'ZIPファイルを保存しました。'
  return ''
}

export default function PhotoDetailPage() {
  const { roomId, photoId } = useParams()
  const navigate = useNavigate()
  const photosQuery = usePhotos(roomId ?? '')
  const [imageFailedForId, setImageFailedForId] = useState<string | null>(null)
  const [preparedPhotoId, setPreparedPhotoId] = useState('')
  const [notice, setNotice] = useState('')
  const photoIds = photosQuery.state === 'success' ? photosQuery.photos.map((photo) => photo.id) : undefined
  const selection = usePhotoSelection(photoIds)
  const download = usePhotoDownload(roomId ?? '')

  if (!roomId || !photoId) {
    return <main className="page"><section className="card photo-state"><h1>写真を開けません</h1><p className="muted">URLを確認してください。</p><Link className="button button--secondary" to="/">トップへ戻る</Link></section></main>
  }

  const albumUrl = `/rooms/${encodeURIComponent(roomId)}`
  const errorCode = photosQuery.error ? getPhotoApiErrorCode(photosQuery.error) : ''
  const isExpired = errorCode === 'ROOM_EXPIRED'
  const photoIndex = photosQuery.photos.findIndex((photo) => photo.id === photoId)
  const photo = photoIndex >= 0 ? photosQuery.photos[photoIndex] : undefined
  const isPrepared = download.isPrepared && preparedPhotoId === photoId
  const isBusy = download.progress.status === 'preparing' || download.progress.status === 'saving'

  async function preparePhoto() {
    if (!photo || isBusy) return
    setPreparedPhotoId('')
    setNotice('')
    try {
      const result = await download.prepare([photo.id])
      if (result === 'ready') setPreparedPhotoId(photo.id)
    } catch {
      // The hook exposes the error through progress for the feedback modal.
    }
  }

  async function savePreparedPhoto() {
    if (!isPrepared || isBusy) return
    try {
      setNotice(resultMessage(await download.savePrepared()))
      setPreparedPhotoId('')
    } catch {
      // The hook exposes the error through progress for the feedback modal.
    }
  }

  function navigateToPhoto(nextPhotoId: string) {
    download.cancel()
    setPreparedPhotoId('')
    setNotice('')
    navigate(`${albumUrl}/photos/${encodeURIComponent(nextPhotoId)}`, { replace: true })
  }

  return (
    <main className="page photo-detail-page">
      <header className="topbar"><Link className="wordmark" to="/" aria-label="ICHIE ホーム"><img className="ichie-logo" src="/ichie-logo.png" alt="ICHIE" /></Link></header>
      <div className="photo-detail__toolbar">
        <Link className="button button--secondary" to={albumUrl}>アルバムへ戻る</Link>
        <span className="eyebrow">写真詳細</span>
      </div>

      {photosQuery.isLoading ? (
        <div className="photo-state"><LoadingIndicator label="写真を読み込んでいます…" /></div>
      ) : photosQuery.error ? (
        <section className="card photo-state" role="alert">
          <h1>{isExpired ? 'アルバムの期限が切れました' : '写真を読み込めませんでした'}</h1>
          <p className="muted">{getPhotoErrorMessage(errorCode)}</p>
          {!isExpired && <button className="button button--secondary" type="button" onClick={photosQuery.reload}>もう一度読み込む</button>}
        </section>
      ) : !photo ? (
        <section className="card photo-state" role="status">
          <h1>写真が見つかりません</h1>
          <p className="muted">この写真は削除されたか、URLが正しくありません。</p>
        </section>
      ) : (
        <>
          <PhotoViewer
            photo={photo}
            index={photoIndex}
            total={photosQuery.photos.length}
            onPrevious={photoIndex > 0 ? () => navigateToPhoto(photosQuery.photos[photoIndex - 1].id) : undefined}
            onNext={photoIndex < photosQuery.photos.length - 1 ? () => navigateToPhoto(photosQuery.photos[photoIndex + 1].id) : undefined}
            onImageError={() => setImageFailedForId(photo.id)}
            isSelected={selection.selectedIds.has(photo.id)}
            onToggleSelect={selection.togglePhoto}
          />
          <div className="photo-detail__save-actions">
            {isPrepared
              ? <button className="button button--secondary" type="button" onClick={() => { void savePreparedPhoto() }} disabled={isBusy}>この写真を保存</button>
              : <button className="button button--secondary" type="button" onClick={() => { void preparePhoto() }} disabled={isBusy}>保存の準備</button>}
          </div>
          {imageFailedForId === photo.id && (
            <section className="photo-state" role="alert">
              <p className="muted">表示用URLの期限が切れた可能性があります。</p>
              <button className="button button--secondary" type="button" onClick={() => { setImageFailedForId(null); photosQuery.reload() }}>画像を再読み込み</button>
            </section>
          )}
          {notice && <p className="photo-state photo-state--notice" role="status">{notice}</p>}
          <PhotoDownloadFeedback progress={download.progress} cancel={download.cancel} />
        </>
      )}
    </main>
  )
}
