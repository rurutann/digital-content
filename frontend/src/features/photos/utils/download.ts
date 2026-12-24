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

export type SaveFilesResult = "shared" | "downloaded";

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

/** Fetches source photos before the user presses Share, preserving their names and MIME types. */
export async function prepareFiles(sources: DownloadSource[], signal?: AbortSignal): Promise<File[]> {
  if (sources.length === 0) throw new Error("保存する写真が選択されていません。");

  return Promise.all(sources.map(async ({ url, fileName, mimeType }) => {
    const response = await fetch(url, { signal });
    if (!response.ok) {
      throw new Error(`${fileName} を取得できませんでした (HTTP ${response.status})。`);
    }

    const blob = await response.blob();
    const type = blob.type || mimeType || inferMimeType(fileName);
    return new File([blob], fileName, { type });
  }));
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

/**
 * Saves files that have already been prepared. Call from a button handler so
 * the native share sheet receives the browser's user activation. Multiple
 * files require file sharing; this does not silently launch multiple downloads.
 */
export async function savePreparedFiles(files: File[]): Promise<SaveFilesResult> {
  if (files.length === 0) throw new Error("保存する写真が選択されていません。");

  if (getFileShareSupport(files) === "supported") {
    await shareFiles(files);
    return "shared";
  }

  if (files.length === 1) {
    downloadWithAnchor(files[0], files[0].name);
    return "downloaded";
  }

  throw new Error("この端末では複数写真の共有に対応していません。1枚ずつ保存してください。");
}
