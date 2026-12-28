import { Link, useParams } from 'react-router-dom'
import LoadingIndicator from '../components/LoadingIndicator'
import { PhotoGrid } from '../features/photos/components/PhotoGrid'
import { UploadPanel } from '../features/photos/components/UploadPanel'
import { getPhotoApiErrorCode, getPhotoErrorMessage } from '../features/photos/api'
import { SelectionToolbar } from '../features/photos/components/SelectionToolbar'
import { usePhotoSelection } from '../features/photos/hooks/usePhotoSelection'
import { usePhotos } from '../features/photos/hooks/usePhotos'

export default function AlbumPage() {
  const { roomId } = useParams()
  const photosQuery = usePhotos(roomId ?? '')
  const photoIds = photosQuery.state === 'success' ? photosQuery.photos.map((photo) => photo.id) : undefined
  const selection = usePhotoSelection(photoIds)

  if (!roomId) {
    return <main className="page"><section className="card photo-state"><h1>アルバムを開けません</h1><p className="muted">URLを確認して、もう一度開いてください。</p><Link className="button button--secondary" to="/">トップへ戻る</Link></section></main>
  }

  const errorCode = photosQuery.error ? getPhotoApiErrorCode(photosQuery.error) : ''
  const isExpired = errorCode === 'ROOM_EXPIRED'

  return (
    <main className="page album-page">
      <header className="topbar"><Link className="wordmark" to="/" aria-label="ICHIE ホーム"><img className="ichie-logo" src="/ichie-logo.png" alt="ICHIE" /></Link></header>
      <section className="album-heading">
        <p className="eyebrow">アルバム</p>
        <Link className="button button--secondary" to={`/rooms/${encodeURIComponent(roomId)}/invite`}>招待画面へ</Link>
      </section>

      {!isExpired && <UploadPanel roomId={roomId} onUploaded={photosQuery.reload} />}

      {photosQuery.isLoading ? (
        <div className="photo-state"><LoadingIndicator label="写真を読み込んでいます…" /></div>
      ) : photosQuery.error ? (
        <section className="card photo-state" role="alert">
          <h2>{isExpired ? 'アルバムの期限が切れました' : '写真を読み込めませんでした'}</h2>
          <p className="muted">{getPhotoErrorMessage(errorCode)}</p>
          {!isExpired && <button className="button button--secondary" type="button" onClick={photosQuery.reload}>もう一度読み込む</button>}
        </section>
      ) : photosQuery.photos.length === 0 ? (
        <section className="card photo-state" aria-live="polite">
          <h2>まだ写真がありません</h2>
          <p className="muted">写真を投稿すると、ここに表示されます。</p>
        </section>
      ) : (
        <>
          {photosQuery.photos.length > 0 && <SelectionToolbar roomId={roomId} photoIds={photoIds ?? []} />}
          <PhotoGrid
            photos={photosQuery.photos}
            roomId={roomId}
            selectedIds={selection.selectedIds}
            isSelecting={selection.isSelectionMode}
            onToggleSelect={selection.togglePhoto}
            onLongPress={(photoId) => selection.startSelection(photoId)}
          />
        </>
      )}
    </main>
  )
}
