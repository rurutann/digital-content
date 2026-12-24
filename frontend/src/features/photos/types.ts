import type { Tables } from '../../types/database';

/** A row from the T01 photos table. Database field names stay snake_case. */
export type PhotoRecord = Tables<'photos'>;

/** A photo row with signed URLs for the album thumbnail and full-size viewer. */
export type Photo = PhotoRecord & {
  /** Thumbnail URL, or the original URL when no thumbnail was generated. */
  display_url: string;
  /** Full-size original URL for the detail view and downloads. */
  original_url: string;
};

export type PhotoListState = 'idle' | 'loading' | 'success' | 'error';

export type PhotoApiErrorCode =
  | 'UNAUTHENTICATED'
  | 'NOT_MEMBER'
  | 'FORBIDDEN'
  | 'ROOM_NOT_FOUND'
  | 'PHOTO_NOT_FOUND'
  | 'ROOM_EXPIRED'
  | 'PHOTO_LIMIT_EXCEEDED'
  | 'STORAGE_LIMIT_EXCEEDED'
  | 'FILE_TOO_LARGE'
  | 'UNSUPPORTED_FORMAT'
  | 'INTERNAL_ERROR'
  | (string & {});

export type PhotoApiError = Error & { code: PhotoApiErrorCode };

export type PhotoUploadStatus = 'waiting' | 'uploading' | 'succeeded' | 'failed';

export type PhotoUploadItem = {
  id: string;
  /** Stable photo_id shared by Storage upload, registration, and retries. */
  photoId: string;
  file: File;
  status: PhotoUploadStatus;
  errorCode?: PhotoApiErrorCode;
};
