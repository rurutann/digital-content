type FileShareNavigator = Navigator & {
  canShare?: (data: { files: File[] }) => boolean;
  share?: (data: { files: File[] }) => Promise<void>;
};

export type DownloadSource = {
  /** A public or signed URL that the browser is allowed to fetch (CORS permitting). */
  url: string;
  fileName: string;
  /** Used when the response does not include a Content-Type header. */
  mimeType?: string;
};

export type FileShareSupport = "supported" | "insecure-context" | "unsupported" | "files-not-shareable";

export type SaveFilesResult = "shared" | "downloaded" | "zipped" | "cancelled";

export const MAX_CONCURRENT_DOWNLOAD_FETCHES = 3;

export class ExpiredPhotoDownloadUrlError extends Error {
  readonly code = 'PHOTO_DOWNLOAD_URL_EXPIRED';

  constructor(fileName: string) {
    super(`${fileName} の保存用URLが期限切れです。URLを取り直してください。`);
    this.name = 'ExpiredPhotoDownloadUrlError';
  }
}

function inferMimeType(fileName: string): string {
  const extension = fileName.split(".").pop()?.toLowerCase();
  switch (extension) {
    case "jpg":
    case "jpeg":
      return "image/jpeg";
    case "png":
      return "image/png";
    case "heic":
      return "image/heic";
    case "webp":
      return "image/webp";
    default:
      return "application/octet-stream";
  }
}

/** Fetches photos before the user presses Share, preserving names and MIME types. */
export async function prepareFiles(
  sources: DownloadSource[],
  signal?: AbortSignal,
  onProgress?: (completed: number, total: number) => void,
): Promise<File[]> {
  if (sources.length === 0) throw new Error("保存する写真が選択されていません。");

  const files = new Array<File>(sources.length);
  let nextIndex = 0;
  let completed = 0;
  let failed = false;
  const requestController = new AbortController();
  const abortRequests = () => requestController.abort();
  signal?.addEventListener('abort', abortRequests, { once: true });
  const worker = async () => {
    while (true) {
      if (failed || signal?.aborted) throw new DOMException('The operation was aborted.', 'AbortError');
      const index = nextIndex;
      nextIndex += 1;
      if (index >= sources.length) return;

      const { url, fileName, mimeType } = sources[index];
      try {
        const response = await fetch(url, { signal: requestController.signal });
        if (response.status === 401 || response.status === 403) {
          throw new ExpiredPhotoDownloadUrlError(fileName);
        }
        if (response.status === 400) {
          let body: unknown;
          try {
            body = await response.json();
          } catch {
            body = undefined;
          }
          if (
            typeof body === 'object' &&
            body !== null &&
            (('error' in body && body.error === 'InvalidJWT') || ('code' in body && body.code === 'InvalidJWT'))
          ) {
            throw new ExpiredPhotoDownloadUrlError(fileName);
          }
        }
        if (!response.ok) {
          throw new Error(`${fileName} を取得できませんでした (HTTP ${response.status})。`);
        }

        const blob = await response.blob();
        const type = blob.type || mimeType || inferMimeType(fileName);
        files[index] = new File([blob], fileName, { type });
        completed += 1;
        onProgress?.(completed, sources.length);
      } catch (error) {
        failed = true;
        requestController.abort();
        throw error;
      }
    }
  };

  const workerCount = Math.min(MAX_CONCURRENT_DOWNLOAD_FETCHES, sources.length);
  try {
    await Promise.all(Array.from({ length: workerCount }, () => worker()));
    return files;
  } finally {
    signal?.removeEventListener('abort', abortRequests);
  }
}

/** Reports whether the current browser can share this set of files. */
export function getFileShareSupport(files: File[]): FileShareSupport {
  if (typeof window === "undefined" || !window.isSecureContext) return "insecure-context";
  if (typeof navigator === "undefined") return "unsupported";
  const shareNavigator = navigator as FileShareNavigator;
  if (!shareNavigator.canShare || !shareNavigator.share) return "unsupported";
  try {
    return shareNavigator.canShare({ files }) ? "supported" : "files-not-shareable";
  } catch {
    return "files-not-shareable";
  }
}

/**
 * Starts native sharing. Call directly from a user click after files are ready;
 * browsers can reject calls without a fresh user activation.
 */
export async function shareFiles(files: File[]): Promise<void> {
  if (files.length === 0) throw new Error("共有する写真が選択されていません。");
  const support = getFileShareSupport(files);
  if (support !== "supported") {
    throw new Error(`Web Share API cannot share these files (${support}).`);
  }
  await (navigator as FileShareNavigator).share?.({ files });
}

/** Triggers one standard browser download. Used to compare `<a download>` behavior. */
export function downloadWithAnchor(file: Blob, fileName: string): void {
  const objectUrl = URL.createObjectURL(file);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = fileName;
  anchor.hidden = true;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();

  // Keep the object URL alive briefly so mobile browsers can begin the download.
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 30_000);
}

const crcTable = Array.from({ length: 256 }, (_, value) => {
  let crc = value;
  for (let bit = 0; bit < 8; bit += 1) crc = (crc & 1) ? (0xedb88320 ^ (crc >>> 1)) : (crc >>> 1);
  return crc >>> 0;
});

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8)) >>> 0;
  return (crc ^ 0xffffffff) >>> 0;
}

function writeZipHeader(size: number, signature: number): Uint8Array {
  const header = new Uint8Array(size);
  new DataView(header.buffer).setUint32(0, signature, true);
  return header;
}

async function createStoredZip(files: File[]): Promise<Blob> {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let localOffset = 0;

  for (const file of files) {
    const name = encoder.encode(file.name);
    const data = new Uint8Array(await file.arrayBuffer());
    const checksum = crc32(data);
    const local = writeZipHeader(30, 0x04034b50);
    const localView = new DataView(local.buffer);
    localView.setUint16(4, 20, true);
    localView.setUint16(6, 0x0800, true); // UTF-8 file name
    localView.setUint16(12, 0x0021, true); // 1980-01-01 (minimum DOS date)
    localView.setUint32(14, checksum, true);
    localView.setUint32(18, data.length, true);
    localView.setUint32(22, data.length, true);
    localView.setUint16(26, name.length, true);
    localParts.push(local, name, data);

    const central = writeZipHeader(46, 0x02014b50);
    const centralView = new DataView(central.buffer);
    centralView.setUint16(4, 20, true);
    centralView.setUint16(6, 20, true);
    centralView.setUint16(8, 0x0800, true);
    centralView.setUint16(14, 0x0021, true);
    centralView.setUint32(16, checksum, true);
    centralView.setUint32(20, data.length, true);
    centralView.setUint32(24, data.length, true);
    centralView.setUint16(28, name.length, true);
    centralView.setUint32(42, localOffset, true);
    centralParts.push(central, name);
    localOffset += local.length + name.length + data.length;
  }

  const centralSize = centralParts.reduce((total, part) => total + part.length, 0);
  const end = writeZipHeader(22, 0x06054b50);
  const endView = new DataView(end.buffer);
  endView.setUint16(8, files.length, true);
  endView.setUint16(10, files.length, true);
  endView.setUint32(12, centralSize, true);
  endView.setUint32(16, localOffset, true);
  const parts = [...localParts, ...centralParts, end].map((part) => part.buffer as ArrayBuffer);
  return new Blob(parts, { type: 'application/zip' });
}

/**
 * Saves files that have already been prepared. Call from a button handler so
 * the native share sheet receives the browser's user activation. Multiple
 * files use a locally generated ZIP when native file sharing is unavailable.
 */
export async function savePreparedFiles(files: File[]): Promise<SaveFilesResult> {
  if (files.length === 0) throw new Error("保存する写真が選択されていません。");

  if (getFileShareSupport(files) === "supported") {
    try {
      await shareFiles(files);
      return "shared";
    } catch (error) {
      if (isAbortError(error)) return 'cancelled';
      throw error;
    }
  }

  if (files.length === 1) {
    downloadWithAnchor(files[0], files[0].name);
    return "downloaded";
  }

  const blob = await createStoredZip(files);
  downloadWithAnchor(blob, `ichie_${utcDateStamp()}.zip`);
  return 'zipped';
}

function utcDateStamp(date = new Date()): string {
  return `${date.getUTCFullYear()}${String(date.getUTCMonth() + 1).padStart(2, '0')}${String(date.getUTCDate()).padStart(2, '0')}`;
}

function isAbortError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'name' in error && error.name === 'AbortError';
}
