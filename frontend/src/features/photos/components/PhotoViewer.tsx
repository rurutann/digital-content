import type { Photo } from '../types'

export type PhotoViewerProps = {
  photo: Photo
  index: number
  total: number
  onPrevious?: () => void
  onNext?: () => void
  onImageError?: () => void
  isSelected?: boolean
  onToggleSelect?: (photoId: string) => void
}

export function PhotoViewer({ photo, index, total, onPrevious, onNext, onImageError, isSelected = false, onToggleSelect }: PhotoViewerProps) {
  return (
    <section className="photo-viewer" aria-label="写真詳細">
      <div className="photo-viewer__frame">
        {onPrevious && <button className="photo-viewer__nav photo-viewer__nav--previous" type="button" onClick={onPrevious} aria-label="前の写真">‹</button>}
        <img className="photo-viewer__image" src={photo.original_url} alt={`写真 ${index + 1}`} onError={onImageError} />
        {onNext && <button className="photo-viewer__nav photo-viewer__nav--next" type="button" onClick={onNext} aria-label="次の写真">›</button>}
        {onToggleSelect && (
          <button
            className={`photo-viewer__select${isSelected ? ' photo-viewer__select--selected' : ''}`}
            type="button"
            aria-label={isSelected ? '選択を解除' : '写真を選択'}
            aria-pressed={isSelected}
            onClick={() => onToggleSelect(photo.id)}
          >
            {isSelected ? '✓' : ''}
          </button>
        )}
      </div>
      <p className="photo-viewer__position" aria-live="polite">{index + 1} / {total}</p>
    </section>
  )
}
