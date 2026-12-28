import { Link } from 'react-router-dom'
import type { Photo } from '../types'

export type PhotoGridProps = {
  photos: Photo[]
  roomId: string
  /** Reserved for the S04 selection flow. */
  selectedIds?: ReadonlySet<string>
  /** Reserved for the S04 selection flow. */
  isSelecting?: boolean
  /** Reserved for the S04 selection flow. */
  onToggleSelect?: (photoId: string) => void
  /** Reserved for the S04 long-press flow. */
  onLongPress?: (photoId: string) => void
}

export function PhotoGrid({ photos, roomId }: PhotoGridProps) {
  return (
    <ul className="photo-grid" aria-label="アルバムの写真">
      {photos.map((photo, index) => (
        <li className="photo-grid__item" key={photo.id}>
          <Link
            className="photo-grid__link"
            to={`/rooms/${encodeURIComponent(roomId)}/photos/${encodeURIComponent(photo.id)}`}
            aria-label={`写真 ${index + 1} を開く`}
          >
            <img
              className="photo-grid__image"
              src={photo.display_url}
              alt={`アルバムの写真 ${index + 1}`}
              loading="lazy"
              decoding="async"
            />
          </Link>
        </li>
      ))}
    </ul>
  )
}
