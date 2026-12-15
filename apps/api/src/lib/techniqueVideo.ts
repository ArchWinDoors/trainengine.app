import { buildYouTubeEmbedUrl, buildYouTubeThumbnailUrl } from "@trainengine/shared";
import { resolveCdnUrl } from "./s3.js";

export const MAX_TECHNIQUE_VIDEO_BYTES = 40 * 1024 * 1024; // 40 MB hard limit

export const ALLOWED_TECHNIQUE_VIDEO_MIME: Record<string, string> = {
  "video/mp4": "mp4",
  "video/quicktime": "mov",
  "video/webm": "webm",
};

export interface TechniqueVideoLevel {
  videoKey?: string | null;
  ytId?: string | null;
  ytStart?: number | null;
}

export interface TechniqueVideoPayload {
  source: "upload" | "youtube";
  videoKey: string | null;
  videoUrl: string | null;
  youtubeVideoId: string | null;
  startSec: number | null;
  thumbnailUrl: string | null;
  embedUrl: string | null;
}

export function isValidTrainerTechniqueVideoKey(trainerId: string, key: string): boolean {
  const prefix = `trainers/${trainerId}/technique/`;
  if (!key.startsWith(prefix)) return false;
  if (key.includes("..")) return false;
  return /^trainers\/[a-zA-Z0-9-]+\/technique\/[a-zA-Z0-9/_-]+\.(mp4|mov|webm)$/i.test(key);
}

/**
 * Resolves the highest-priority technique video across levels
 * (e.g., Routine override > Trainer library override > Custom exercise default).
 * Within a given level, a directly uploaded CDN video takes precedence over a YouTube link.
 */
export function resolveTechniqueVideoPayload(levels: TechniqueVideoLevel[]): TechniqueVideoPayload | null {
  for (const level of levels) {
    if (level.videoKey) {
      const videoUrl = resolveCdnUrl(level.videoKey);
      if (videoUrl) {
        return {
          source: "upload",
          videoKey: level.videoKey,
          videoUrl,
          youtubeVideoId: null,
          startSec: null,
          thumbnailUrl: null,
          embedUrl: null,
        };
      }
    }
    if (level.ytId) {
      return {
        source: "youtube",
        videoKey: null,
        videoUrl: null,
        youtubeVideoId: level.ytId,
        startSec: level.ytStart ?? null,
        thumbnailUrl: buildYouTubeThumbnailUrl(level.ytId),
        embedUrl: buildYouTubeEmbedUrl(level.ytId, level.ytStart ?? null),
      };
    }
  }
  return null;
}
