import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { QRCodeSVG } from 'qrcode.react'
import Button from '../components/Button'

export default function InvitePage() {
  const { roomId } = useParams()
  const [copyMessage, setCopyMessage] = useState('')

  if (!roomId) {
    return (
      <main className="page page--center">
        <section className="card invite-card">
          <h1>招待URLを表示できません</h1>
          <p className="muted">URLを確認して、もう一度開いてください。</p>
          <Link className="button button--primary" to="/">トップへ戻る</Link>
        </section>
      </main>
    )
  }

  const albumUrl = `${window.location.origin}/rooms/${encodeURIComponent(roomId)}`

  async function copyInviteUrl() {
    try {
      await navigator.clipboard.writeText(albumUrl)
      setCopyMessage('URLをコピーしました。')
    } catch {
      setCopyMessage('コピーできませんでした。URLを選択してコピーしてください。')
    }
  }

  return (
    <main className="page">
      <header className="topbar">
        <Link className="wordmark" to="/" aria-label="ICHIE ホーム"><img className="ichie-logo" src="/ichie-logo.png" alt="ICHIE" /></Link>
      </header>
      <section className="card invite-card">
        <p className="eyebrow">招待</p>
        <h1>アルバムに招待する</h1>
        <p className="muted">QRコードを読み取るか、URLを共有してください。</p>
        <div className="invite-qr" aria-label="アルバムを開くQRコード">
          <QRCodeSVG value={albumUrl} size={216} level="M" title="アルバムを開くQRコード" />
        </div>
        <div className="invite-url-row">
          <Button
            type="button"
            variant="secondary"
            className="invite-copy-button"
            onClick={copyInviteUrl}
            aria-label="招待URLをコピー"
            title="招待URLをコピー"
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8">
              <rect x="8" y="8" width="12" height="12" rx="2" />
              <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
            </svg>
          </Button>
          <input className="invite-url" aria-label="招待URL" readOnly value={albumUrl} onFocus={(event) => event.currentTarget.select()} />
        </div>
        <p className="copy-message" role="status" aria-live="polite">{copyMessage}</p>
        <Link className="button button--primary invite-album-button" to={`/rooms/${encodeURIComponent(roomId)}`}>
          アルバムを開く
        </Link>
      </section>
    </main>
  )
}
