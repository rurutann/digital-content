import { Outlet, useParams } from 'react-router-dom'
import { PhotoSelectionProvider } from '../hooks/usePhotoSelection'

export default function RoomPhotosLayout() {
  const { roomId } = useParams()

  if (!roomId) return <Outlet />

  return <PhotoSelectionProvider key={roomId} roomId={roomId}><Outlet /></PhotoSelectionProvider>
}
