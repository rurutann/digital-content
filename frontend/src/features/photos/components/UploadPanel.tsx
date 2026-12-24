import { useCallback } from 'react';
import type { ChangeEvent } from 'react';
import { usePhotoUpload } from '../hooks/usePhotoUpload';

type UploadPanelProps = {
  roomId: string;
  onUploaded?: () => void;
};

const errorMessages: Record<string, string> = {
  UNAUTHENTICATED: '認証を確認できません。ページを再読み込みしてください。',
  NOT_MEMBER: 'このルームの参加者ではないため、投稿できません。',
  ROOM_NOT_FOUND: 'ルームが見つかりません。',
  PHOTO_LIMIT_EXCEEDED: 'これ以上投稿できません（100枚まで）。',
  STORAGE_LIMIT_EXCEEDED: 'ルームの容量上限に達しました。',
  FILE_TOO_LARGE: '変換後20MB以内の写真を選択してください。',
  UNSUPPORTED_FORMAT: '対応していない形式です。JPEG、PNG、HEICを選択してください。',
  ROOM_EXPIRED: 'ルームの期限が切れています。',
  INTERNAL_ERROR: '投稿に失敗しました。時間をおいて再試行してください。',
};

export function UploadPanel({ roomId, onUploaded }: UploadPanelProps) {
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
        type="file"
        accept="image/jpeg,image/png,image/heic,image/heif,.jpg,.jpeg,.png,.heic,.heif"
        multiple
        disabled={isUploading}
        onChange={handleChange}
      />
      {isUploading && <p role="status">写真を投稿しています…</p>}

      {items.length > 0 && (
        <div aria-live="polite">
          <ul>
            {items.map((item) => (
              <li key={item.id}>
                <span>{item.file.name}</span>{' '}
                {item.status === 'uploading' && <span>投稿中</span>}
                {item.status === 'succeeded' && <span>投稿しました</span>}
                {item.status === 'failed' && (
                  <span role="alert">{errorMessages[item.errorCode ?? ''] ?? '投稿に失敗しました。再試行してください。'}</span>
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
