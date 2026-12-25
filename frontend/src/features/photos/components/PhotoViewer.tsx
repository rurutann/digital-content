import type { Photo } from '../types'

export type PhotoViewerProps = {
  photo: Photo
  index: number
  total: number
  onPrevious?: () => void
  onNext?: () => void
  onImageError?: () => void
  /** Reserved for the S04 selection flow. */
  selectedIds?: ReadonlySet<string>
  /** Reserved for the S04 selection flow. */
  isSelecting?: boolean
  /** Reserved for the S04 selection flow. */
  onToggleSelect?: (photoId: string) => void
}

export function PhotoViewer({ photo, index, total, onPrevious, onNext, onImageError }: PhotoViewerProps) {
  return (
    <section className="photo-viewer" aria-label="写真詳細">
      <div className="photo-viewer__frame">
        {onPrevious && (
          <button className="photo-viewer__nav photo-viewer__nav--previous" type="button" onClick={onPrevious} aria-label="前の写真">
            ‹
          </button>
        )}
        <img className="photo-viewer__image" src={photo.original_url} alt={`写真 ${index + 1}`} onError={onImageError} />
        {onNext && (
          <button className="photo-viewer__nav photo-viewer__nav--next" type="button" onClick={onNext} aria-label="次の写真">
            ›
          </button>
        )}
      </div>
      <p className="photo-viewer__position" aria-live="polite">{index + 1} / {total}</p>
    </section>
  )
}
