import { useRef } from 'react'
import { Link } from 'react-router-dom'
import type { PointerEvent, MouseEvent } from 'react'
import type { Photo } from '../types'

export type PhotoGridProps = {
  photos: Photo[]
  roomId: string
  selectedIds?: ReadonlySet<string>
  isSelecting?: boolean
  onToggleSelect?: (photoId: string) => void
  onLongPress?: (photoId: string) => void
}

const longPressDelay = 450
const movementTolerance = 10

export function PhotoGrid({ photos, roomId, selectedIds = new Set(), isSelecting = false, onToggleSelect, onLongPress }: PhotoGridProps) {
  const timer = useRef<number | null>(null)
  const startPoint = useRef<{ x: number; y: number } | null>(null)
  const suppressClick = useRef(false)

  function clearLongPress() {
    if (timer.current !== null) window.clearTimeout(timer.current)
    timer.current = null
    startPoint.current = null
  }

  function beginLongPress(event: PointerEvent<HTMLAnchorElement>, photoId: string) {
    if (event.button !== 0 || !onLongPress || isSelecting) return
    startPoint.current = { x: event.clientX, y: event.clientY }
    timer.current = window.setTimeout(() => {
      timer.current = null
      suppressClick.current = true
      onLongPress(photoId)
    }, longPressDelay)
  }

  function movePointer(event: PointerEvent<HTMLAnchorElement>) {
    if (!startPoint.current) return
    const dx = event.clientX - startPoint.current.x
    const dy = event.clientY - startPoint.current.y
    if (Math.hypot(dx, dy) > movementTolerance) clearLongPress()
  }

  function handlePhotoClick(event: MouseEvent<HTMLAnchorElement>, photoId: string) {
    if (suppressClick.current) {
      event.preventDefault()
      suppressClick.current = false
      return
    }
    if (isSelecting) {
      event.preventDefault()
      onToggleSelect?.(photoId)
    }
  }

  return (
    <ul className="photo-grid" aria-label="アルバムの写真">
      {photos.map((photo, index) => {
        const selected = selectedIds.has(photo.id)
        return (
          <li className={`photo-grid__item${selected ? ' photo-grid__item--selected' : ''}`} key={photo.id}>
            <Link
              className="photo-grid__link"
              to={`/rooms/${encodeURIComponent(roomId)}/photos/${encodeURIComponent(photo.id)}`}
              aria-label={`写真 ${index + 1}${selected ? '、選択中' : ''} を開く`}
              aria-pressed={isSelecting ? selected : undefined}
              onPointerDown={(event) => beginLongPress(event, photo.id)}
              onPointerMove={movePointer}
              onPointerUp={clearLongPress}
              onPointerCancel={clearLongPress}
              onPointerLeave={clearLongPress}
              onContextMenu={(event) => event.preventDefault()}
              onClick={(event) => handlePhotoClick(event, photo.id)}
            >
              <img className="photo-grid__image" src={photo.display_url} alt={`アルバムの写真 ${index + 1}`} loading="lazy" decoding="async" />
              {isSelecting && <span className="photo-grid__check" aria-hidden="true">{selected ? '✓' : ''}</span>}
            </Link>
          </li>
        )
      })}
    </ul>
  )
}
