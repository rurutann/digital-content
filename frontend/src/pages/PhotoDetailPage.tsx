import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import LoadingIndicator from '../components/LoadingIndicator'
import { getPhotoApiErrorCode, getPhotoErrorMessage } from '../features/photos/api'
import { PhotoViewer } from '../features/photos/components/PhotoViewer'
import { usePhotos } from '../features/photos/hooks/usePhotos'

export default function PhotoDetailPage() {
  const { roomId, photoId } = useParams()
  const navigate = useNavigate()
  const photosQuery = usePhotos(roomId ?? '')
  const [imageFailedForId, setImageFailedForId] = useState<string | null>(null)

  if (!roomId || !photoId) {
    return <main className="page"><section className="card photo-state"><h1>写真を開けません</h1><p className="muted">URLを確認してください。</p><Link className="button button--secondary" to="/">トップへ戻る</Link></section></main>
  }

  const albumUrl = `/rooms/${encodeURIComponent(roomId)}`
  const errorCode = photosQuery.error ? getPhotoApiErrorCode(photosQuery.error) : ''
  const isExpired = errorCode === 'ROOM_EXPIRED'
  const photoIndex = photosQuery.photos.findIndex((photo) => photo.id === photoId)
  const photo = photoIndex >= 0 ? photosQuery.photos[photoIndex] : undefined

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
          <h1>{errorCode === 'ROOM_EXPIRED' ? 'アルバムの期限が切れました' : '写真を読み込めませんでした'}</h1>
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
            onPrevious={photoIndex > 0 ? () => navigate(`${albumUrl}/photos/${encodeURIComponent(photosQuery.photos[photoIndex - 1].id)}`, { replace: true }) : undefined}
            onNext={photoIndex < photosQuery.photos.length - 1 ? () => navigate(`${albumUrl}/photos/${encodeURIComponent(photosQuery.photos[photoIndex + 1].id)}`, { replace: true }) : undefined}
            onImageError={() => setImageFailedForId(photo.id)}
          />
          {imageFailedForId === photo.id && (
            <section className="photo-state" role="alert">
              <p className="muted">表示用URLの期限が切れた可能性があります。</p>
              <button className="button button--secondary" type="button" onClick={() => { setImageFailedForId(null); photosQuery.reload() }}>画像を再読み込み</button>
            </section>
          )}
        </>
      )}
    </main>
  )
}
