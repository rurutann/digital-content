import { useCallback, useRef } from 'react';
import type { ChangeEvent } from 'react';
import { getPhotoErrorMessage } from '../api';
import { usePhotoUpload } from '../hooks/usePhotoUpload';

type UploadPanelProps = {
  roomId: string;
  onUploaded?: () => void;
};

export function UploadPanel({ roomId, onUploaded }: UploadPanelProps) {
  const fileInput = useRef<HTMLInputElement>(null);
  const handleUploaded = useCallback(() => onUploaded?.(), [onUploaded]);
  const { items, isUploading, uploadFiles, retryFailed, clearCompleted } = usePhotoUpload(roomId, handleUploaded);
  const failedCount = items.filter((item) => item.status === 'failed').length;

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = '';
    void uploadFiles(files);
  };

  return (
    <section aria-label="写真を投稿">
      <input
        ref={fileInput}
        className="visually-hidden"
        type="file"
        accept="image/jpeg,image/png,image/heic,image/heif,.jpg,.jpeg,.png,.heic,.heif"
        multiple
        disabled={isUploading}
        onChange={handleChange}
      />
      <button
        className="button button--primary photo-add-button"
        type="button"
        disabled={isUploading}
        onClick={() => fileInput.current?.click()}
      >
        写真を追加
      </button>
      {isUploading && <p role="status">写真を投稿しています…</p>}

      {items.length > 0 && (
        <div aria-live="polite">
          <ul>
            {items.map((item) => (
              <li key={item.id}>
                <span>{item.file.name}</span>{' '}
                {item.status === 'waiting' && <span>待機中</span>}
                {item.status === 'uploading' && <span>投稿中</span>}
                {item.status === 'succeeded' && <span>投稿しました</span>}
                {item.status === 'failed' && (
                  <span role="alert">{getPhotoErrorMessage(item.errorCode ?? '')}</span>
                )}
              </li>
            ))}
          </ul>
          {failedCount > 0 && (
            <button type="button" onClick={() => void retryFailed()} disabled={isUploading}>
              失敗した写真を再試行（{failedCount}件）
            </button>
          )}
          {!isUploading && items.some((item) => item.status === 'succeeded') && (
            <button type="button" onClick={clearCompleted}>投稿済みを閉じる</button>
          )}
        </div>
      )}
    </section>
  );
}
