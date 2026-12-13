export interface ParsedYouTubeVideo {
  videoId: string;
  startSec: number | null;
  isShort: boolean;
}

const YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{11}$/;

function parseTimestamp(raw: string | null): number | null {
  if (!raw) return null;
  if (/^\d+$/.test(raw)) {
    const secs = Number(raw);
    return Number.isFinite(secs) && secs >= 0 ? secs : null;
  }
  // Supports e.g. 1h2m30s, 2m15s, 45s
  const match = raw.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/i);
  if (!match || (!match[1] && !match[2] && !match[3])) return null;
  const h = Number(match[1] || 0);
  const m = Number(match[2] || 0);
  const s = Number(match[3] || 0);
  return h * 3600 + m * 60 + s;
}

/**
 * Safely parses any YouTube URL (watch, youtu.be, shorts, embed) or bare 11-char ID.
 * Returns null if the input is not a valid YouTube link/ID so untrusted URLs can never
 * be rendered in an iframe.
 */
export function parseYouTubeInput(input: string | null | undefined): ParsedYouTubeVideo | null {
  if (!input) return null;
  const trimmed = input.trim();
  if (!trimmed) return null;

  if (YOUTUBE_ID_RE.test(trimmed)) {
    return { videoId: trimmed, startSec: null, isShort: false };
  }

  let url: URL;
  try {
    url = new URL(trimmed.startsWith("http") ? trimmed : `https://${trimmed}`);
  } catch {
    return null;
  }

  const host = url.hostname.toLowerCase().replace(/^www\./, "").replace(/^m\./, "");
  let videoId: string | null = null;
  let isShort = false;

  if (host === "youtu.be") {
    videoId = url.pathname.split("/").filter(Boolean)[0] ?? null;
  } else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    const parts = url.pathname.split("/").filter(Boolean);
    if (parts[0] === "watch") {
      videoId = url.searchParams.get("v");
    } else if (parts[0] === "shorts" && parts[1]) {
      videoId = parts[1];
      isShort = true;
    } else if ((parts[0] === "embed" || parts[0] === "v") && parts[1]) {
      videoId = parts[1];
    }
  } else {
    return null;
  }

  if (!videoId || !YOUTUBE_ID_RE.test(videoId)) return null;

  const startSec =
    parseTimestamp(url.searchParams.get("t")) ??
    parseTimestamp(url.searchParams.get("start"));

  return { videoId, startSec, isShort };
}

export function buildYouTubeEmbedUrl(videoId: string, startSec?: number | null): string {
  const params = new URLSearchParams({
    rel: "0",
    modestbranding: "1",
    playsinline: "1",
    autoplay: "1",
  });
  if (startSec && startSec > 0) {
    params.set("start", String(Math.floor(startSec)));
  }
  return `https://www.youtube-nocookie.com/embed/${videoId}?${params.toString()}`;
}

export function buildYouTubeThumbnailUrl(videoId: string): string {
  return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
}
