import { apiFetch } from "./api";

export const MAX_TECHNIQUE_VIDEO_BYTES = 40 * 1024 * 1024; // 40 MB

export interface TechniqueVideoInfo {
  source?: "upload" | "youtube";
  videoKey?: string | null;
  videoUrl?: string | null;
  youtubeVideoId?: string | null;
  startSec?: number | null;
  thumbnailUrl?: string | null;
  embedUrl?: string | null;
}

const EXT_TO_MIME: Record<string, "video/mp4" | "video/quicktime" | "video/webm"> = {
  mp4: "video/mp4",
  m4v: "video/mp4",
  mov: "video/quicktime",
  webm: "video/webm",
};

export function inferTechniqueVideoMime(file: File): "video/mp4" | "video/quicktime" | "video/webm" | null {
  if (file.type === "video/mp4" || file.type === "video/quicktime" || file.type === "video/webm") {
    return file.type;
  }
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  return EXT_TO_MIME[ext] ?? null;
}

export function formatFileSizeMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Validates file format + 40 MB limit, requests a presigned S3 PUT URL from the API,
 * and uploads directly to the CDN bucket with live progress callbacks.
 */
export async function uploadTrainerTechniqueVideo(params: {
  file: File;
  exerciseSlug?: string;
  onProgress?: (pct: number) => void;
}): Promise<{ objectKey: string; cdnUrl: string }> {
  const { file, exerciseSlug, onProgress } = params;

  if (file.size <= 0) {
    throw new Error("The selected video file is empty.");
  }
  if (file.size > MAX_TECHNIQUE_VIDEO_BYTES) {
    throw new Error(
      `Video is ${formatFileSizeMb(file.size)} — maximum allowed size is 40 MB. Try trimming or compressing the clip first.`
    );
  }

  const contentType = inferTechniqueVideoMime(file);
  if (!contentType) {
    throw new Error("Unsupported video format. Please upload an MP4, MOV, or WebM file.");
  }

  const presigned = await apiFetch<{
    uploadUrl: string;
    objectKey: string;
    cdnUrl: string;
  }>("/api/trainer/media/technique-upload-url", {
    method: "POST",
    body: JSON.stringify({
      exerciseSlug: exerciseSlug || undefined,
      contentType,
      fileSizeBytes: file.size,
    }),
  });

  onProgress?.(2);

  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", presigned.uploadUrl, true);
    xhr.setRequestHeader("Content-Type", contentType);
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && ev.total > 0) {
        const pct = Math.min(99, Math.max(2, Math.round((ev.loaded / ev.total) * 100)));
        onProgress?.(pct);
      }
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress?.(100);
        resolve();
      } else {
        reject(new Error(`Upload failed (HTTP ${xhr.status}). Check S3 CORS configuration or try again.`));
      }
    };
    xhr.onerror = () => {
      reject(new Error("Network error while uploading video. Please check your connection and try again."));
    };
    xhr.send(file);
  });

  return {
    objectKey: presigned.objectKey,
    cdnUrl: presigned.cdnUrl,
  };
}
