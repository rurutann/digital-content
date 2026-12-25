import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Button from '../components/Button'
import LoadingIndicator from '../components/LoadingIndicator'
import { createRoom } from '../features/rooms/api'

export default function HomePage() {
  const navigate = useNavigate()
  const [isCreating, setIsCreating] = useState(false)
  const [error, setError] = useState('')

  async function handleCreateRoom() {
    setIsCreating(true)
    setError('')

    try {
      const room = await createRoom()
      navigate(`/rooms/${encodeURIComponent(room.room_id)}/invite`)
    } catch {
      setError('アルバムを作成できませんでした。時間をおいて、もう一度お試しください。')
    } finally {
      setIsCreating(false)
    }
  }

  return (
    <main className="page page--center">
      <section className="card welcome">
        <img className="ichie-logo ichie-logo--large" src="/ichie-logo.png" alt="ICHIE" />
        <h1>アルバムを作る</h1>
        <p className="muted">写真を共有するためのアルバムを作成します。</p>
        {isCreating ? (
          <LoadingIndicator label="アルバムを作成しています…" />
        ) : (
          <Button onClick={handleCreateRoom}>アルバムを作る</Button>
        )}
        {error && <p className="form-error" role="alert">{error}</p>}
      </section>
    </main>
  )
}
