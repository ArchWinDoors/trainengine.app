import React, { useState } from "react";
import { Icon } from "./Icon";

interface YouTubeFacadeProps {
  youtubeVideoId: string;
  thumbnailUrl: string;
  embedUrl: string;
  title: string;
}

/**
 * Click-to-load YouTube facade: renders lightweight thumbnail + branded play pill first,
 * mounting the privacy-enhanced youtube-nocookie.com iframe only when tapped.
 */
export function YouTubeFacade({
  thumbnailUrl,
  embedUrl,
  title,
}: YouTubeFacadeProps) {
  const [playing, setPlaying] = useState(false);

  if (playing) {
    return (
      <div className="relative w-full aspect-video rounded-2xl overflow-hidden bg-black border border-outline-subtle">
        <iframe
          src={embedUrl}
          title={title}
          className="w-full h-full border-0"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
        />
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => setPlaying(true)}
      className="group relative w-full aspect-video rounded-2xl overflow-hidden bg-surface-card-elevated border border-outline-subtle block text-left"
      aria-label={`Play coach technique video for ${title}`}
    >
      <img
        src={thumbnailUrl}
        alt={`${title} coach video thumbnail`}
        loading="lazy"
        className="w-full h-full object-cover opacity-85 group-hover:opacity-100 transition-opacity"
      />
      <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent flex flex-col items-center justify-center gap-2">
        <span className="w-14 h-14 rounded-full bg-primary text-on-primary flex items-center justify-center shadow-lg group-hover:scale-105 transition-transform">
          <Icon name="play_arrow" size={32} filled />
        </span>
        <span className="px-3 py-1 rounded-full bg-black/70 text-xs font-semibold text-on-surface">
          Play Coach Technique Video
        </span>
      </div>
    </button>
  );
}
