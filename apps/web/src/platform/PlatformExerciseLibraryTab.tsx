import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import React, { useState } from "react";
import { Icon } from "../components/Icon";
import { ModalDialog } from "../components/ModalDialog";
import { apiFetch } from "../lib/api";

interface GlobalExerciseRow {
  id: string;
  slug: string;
  name: string;
  category: "strength" | "mobility" | "cardio" | "rehab" | "core";
  primary_muscles: string[];
  secondary_muscles: string[];
  equipment: string | null;
  thumbnail_key: string | null;
  poster_key: string | null;
  demo_video_key: string | null;
  demo_video_webm_key: string | null;
  female_thumbnail_key: string | null;
  female_poster_key: string | null;
  female_demo_video_key: string | null;
  female_demo_video_webm_key: string | null;
  youtube_video_id: string | null;
  youtube_start_sec: number | null;
  instructions: string | null;
  default_metrics: Array<"reps" | "weight" | "time" | "rir" | "distance">;
  is_published: boolean;
  thumbnailUrl: string | null;
  demoVideoUrl: string | null;
  femaleThumbnailUrl: string | null;
  femaleDemoVideoUrl: string | null;
  youtubeThumbUrl: string | null;
}

type MediaGender = "male" | "female";

const CATEGORIES = ["all", "strength", "mobility", "cardio", "rehab", "core"] as const;
const METRIC_OPTIONS = ["reps", "weight", "time", "rir", "distance"] as const;

/**
 * Extracts the first visible frame from a local video File using an offscreen <video> + <canvas>.
 * Returns a compressed WebP (or PNG fallback on Safari) Blob ready to upload as the exercise thumbnail.
 */
async function captureFirstFrameBlob(file: File): Promise<{ blob: Blob; ext: "webp" | "png"; contentType: string } | null> {
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.preload = "auto";
    video.muted = true;
    video.defaultMuted = true;
    video.playsInline = true;
    video.setAttribute("muted", "");
    video.setAttribute("playsinline", "");
    // Briefly mount invisibly so Safari/WebKit actually decodes the video frame
    video.style.position = "fixed";
    video.style.left = "-9999px";
    video.style.top = "-9999px";
    video.style.width = "16px";
    video.style.height = "16px";
    video.style.opacity = "0";
    document.body.appendChild(video);

    let finished = false;
    const finish = (res: { blob: Blob; ext: "webp" | "png"; contentType: string } | null) => {
      if (finished) return;
      finished = true;
      window.clearTimeout(timeout);
      video.pause();
      video.removeAttribute("src");
      video.load();
      video.remove();
      URL.revokeObjectURL(objectUrl);
      resolve(res);
    };

    const timeout = window.setTimeout(() => finish(null), 10000);

    const drawFrame = () => {
      try {
        const vw = video.videoWidth;
        const vh = video.videoHeight;
        if (!vw || !vh) {
          finish(null);
          return;
        }
        const maxWidth = 640;
        const scale = vw > maxWidth ? maxWidth / vw : 1;
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(vw * scale);
        canvas.height = Math.round(vh * scale);
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          finish(null);
          return;
        }
        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

        canvas.toBlob(
          (webpBlob) => {
            if (webpBlob && webpBlob.type === "image/webp" && webpBlob.size > 0) {
              finish({ blob: webpBlob, ext: "webp", contentType: "image/webp" });
              return;
            }
            // Safari fallback to PNG
            canvas.toBlob((pngBlob) => {
              if (pngBlob && pngBlob.size > 0) {
                finish({ blob: pngBlob, ext: "png", contentType: "image/png" });
              } else {
                finish(null);
              }
            }, "image/png");
          },
          "image/webp",
          0.86
        );
      } catch {
        finish(null);
      }
    };

    video.onloadeddata = () => {
      const targetTime = Number.isFinite(video.duration) && video.duration > 0.2 ? 0.1 : 0;
      if (targetTime === 0) {
        requestAnimationFrame(drawFrame);
      } else {
        video.onseeked = () => requestAnimationFrame(drawFrame);
        video.currentTime = targetTime;
      }
    };

    video.onerror = () => finish(null);
    video.src = objectUrl;
    video.load();
  });
}

interface PlatformExerciseLibraryTabProps {
  onNotice: (msg: string) => void;
}

export function PlatformExerciseLibraryTab({ onNotice }: PlatformExerciseLibraryTabProps) {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [catFilter, setCatFilter] = useState<(typeof CATEGORIES)[number]>("all");

  // Modal state
  const [modalMode, setModalMode] = useState<"closed" | "new" | "edit">("closed");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [category, setCategory] = useState<GlobalExerciseRow["category"]>("strength");
  const [equipment, setEquipment] = useState("");
  const [primaryMuscles, setPrimaryMuscles] = useState("");
  const [secondaryMuscles, setSecondaryMuscles] = useState("");
  const [defaultMetrics, setDefaultMetrics] = useState<string[]>(["reps", "weight"]);

  // Male (default) media keys + previews
  const [thumbnailKey, setThumbnailKey] = useState("");
  const [posterKey, setPosterKey] = useState("");
  const [demoVideoKey, setDemoVideoKey] = useState("");
  const [demoVideoWebmKey, setDemoVideoWebmKey] = useState("");
  const [previewMaleVideo, setPreviewMaleVideo] = useState<string | null>(null);
  const [previewMaleThumb, setPreviewMaleThumb] = useState<string | null>(null);

  // Female media keys + previews
  const [femaleThumbnailKey, setFemaleThumbnailKey] = useState("");
  const [femalePosterKey, setFemalePosterKey] = useState("");
  const [femaleDemoVideoKey, setFemaleDemoVideoKey] = useState("");
  const [femaleDemoVideoWebmKey, setFemaleDemoVideoWebmKey] = useState("");
  const [previewFemaleVideo, setPreviewFemaleVideo] = useState<string | null>(null);
  const [previewFemaleThumb, setPreviewFemaleThumb] = useState<string | null>(null);

  const [mediaGender, setMediaGender] = useState<MediaGender>("male");
  const [autoCaptureThumb, setAutoCaptureThumb] = useState(true);

  const [youtubeUrl, setYoutubeUrl] = useState("");
  const [instructions, setInstructions] = useState("");
  const [isPublished, setIsPublished] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);
  const [uploadingSlot, setUploadingSlot] = useState<"video" | "thumb" | "poster" | null>(null);
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);
  const [draggingVideo, setDraggingVideo] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ["platform-exercises"],
    queryFn: () => apiFetch<{ exercises: GlobalExerciseRow[] }>("/api/platform/library/exercises"),
  });

  const openNew = () => {
    setEditingId(null);
    setName("");
    setSlug("");
    setCategory("strength");
    setEquipment("");
    setPrimaryMuscles("");
    setSecondaryMuscles("");
    setDefaultMetrics(["reps", "weight"]);
    setThumbnailKey("");
    setPosterKey("");
    setDemoVideoKey("");
    setDemoVideoWebmKey("");
    setPreviewMaleVideo(null);
    setPreviewMaleThumb(null);
    setFemaleThumbnailKey("");
    setFemalePosterKey("");
    setFemaleDemoVideoKey("");
    setFemaleDemoVideoWebmKey("");
    setPreviewFemaleVideo(null);
    setPreviewFemaleThumb(null);
    setMediaGender("male");
    setAutoCaptureThumb(true);
    setYoutubeUrl("");
    setInstructions("");
    setIsPublished(true);
    setFormError(null);
    setUploadStatus(null);
    setModalMode("new");
  };

  const openEdit = (ex: GlobalExerciseRow) => {
    setEditingId(ex.id);
    setName(ex.name);
    setSlug(ex.slug);
    setCategory(ex.category);
    setEquipment(ex.equipment ?? "");
    setPrimaryMuscles((ex.primary_muscles ?? []).join(", "));
    setSecondaryMuscles((ex.secondary_muscles ?? []).join(", "));
    setDefaultMetrics(ex.default_metrics?.length ? ex.default_metrics : ["reps", "weight"]);
    setThumbnailKey(ex.thumbnail_key ?? "");
    setPosterKey(ex.poster_key ?? "");
    setDemoVideoKey(ex.demo_video_key ?? "");
    setDemoVideoWebmKey(ex.demo_video_webm_key ?? "");
    setPreviewMaleVideo(ex.demoVideoUrl ?? null);
    setPreviewMaleThumb(ex.thumbnailUrl ?? null);
    setFemaleThumbnailKey(ex.female_thumbnail_key ?? "");
    setFemalePosterKey(ex.female_poster_key ?? "");
    setFemaleDemoVideoKey(ex.female_demo_video_key ?? "");
    setFemaleDemoVideoWebmKey(ex.female_demo_video_webm_key ?? "");
    setPreviewFemaleVideo(ex.femaleDemoVideoUrl ?? null);
    setPreviewFemaleThumb(ex.femaleThumbnailUrl ?? null);
    setMediaGender("male");
    setAutoCaptureThumb(true);
    setYoutubeUrl(
      ex.youtube_video_id
        ? `https://youtu.be/${ex.youtube_video_id}${ex.youtube_start_sec ? `?t=${ex.youtube_start_sec}` : ""}`
        : ""
    );
    setInstructions(ex.instructions ?? "");
    setIsPublished(ex.is_published);
    setFormError(null);
    setUploadStatus(null);
    setModalMode("edit");
  };

  async function presignAndPut(args: {
    exerciseSlug: string;
    version: string;
    gender: MediaGender;
    assetType: string;
    contentType: string;
    body: Blob;
  }) {
    const presigned = await apiFetch<{
      uploadUrl: string;
      objectKey: string;
      cdnUrl: string;
    }>("/api/platform/library/exercises/upload-url", {
      method: "POST",
      body: JSON.stringify({
        exerciseSlug: args.exerciseSlug,
        version: args.version,
        gender: args.gender,
        assetType: args.assetType,
      }),
    });

    const putRes = await fetch(presigned.uploadUrl, {
      method: "PUT",
      headers: {
        "Content-Type": args.contentType,
        "Cache-Control": "public, max-age=31536000, immutable",
      },
      body: args.body,
    });
    if (!putRes.ok) {
      throw new Error(`S3 upload failed (HTTP ${putRes.status}). Check your S3 CORS policy & IAM PutObject permission.`);
    }
    return presigned;
  }

  async function uploadExerciseFile(slot: "video" | "thumb" | "poster", file: File) {
    setFormError(null);
    setUploadStatus(null);

    const effectiveSlug = (slug.trim() || name.trim())
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 64);
    if (effectiveSlug.length < 2) {
      setFormError("Enter an Exercise Name (at least 2 characters) before uploading media.");
      return;
    }

    const mime = file.type.toLowerCase();
    const lowerName = file.name.toLowerCase();
    let assetType: string | null = null;
    if (slot === "video") {
      if (mime === "video/mp4" || lowerName.endsWith(".mp4") || lowerName.endsWith(".m4v") || lowerName.endsWith(".mov")) {
        assetType = "demo_mp4";
      } else if (mime === "video/webm" || lowerName.endsWith(".webm")) {
        assetType = "demo_webm";
      } else if (mime === "image/gif" || lowerName.endsWith(".gif")) {
        assetType = "demo_gif";
      }
    } else if (slot === "thumb") {
      if (mime === "image/webp" || lowerName.endsWith(".webp")) assetType = "thumb_webp";
      else if (mime === "image/png" || lowerName.endsWith(".png")) assetType = "thumb_png";
      else if (mime === "image/jpeg" || /\.(jpe?g)$/i.test(lowerName)) assetType = "thumb_jpg";
    } else if (slot === "poster") {
      if (mime === "image/webp" || lowerName.endsWith(".webp")) assetType = "poster_webp";
      else if (mime === "image/png" || lowerName.endsWith(".png")) assetType = "poster_png";
      else if (mime === "image/jpeg" || /\.(jpe?g)$/i.test(lowerName)) assetType = "poster_jpg";
    }

    if (!assetType) {
      setFormError(
        slot === "video"
          ? `Unsupported video format (${file.name}). Upload an MP4, M4V, MOV, WebM, or GIF.`
          : `Unsupported image format (${file.name}). Upload a WebP, PNG, or JPG.`
      );
      return;
    }

    const gender = mediaGender;
    setUploadingSlot(slot);
    try {
      const version = `v${Math.floor(Date.now() / 1000)}`;
      const contentType =
        assetType === "demo_mp4"
          ? "video/mp4"
          : assetType === "demo_webm"
            ? "video/webm"
            : assetType === "demo_gif"
              ? "image/gif"
              : assetType.endsWith("_png")
                ? "image/png"
                : assetType.endsWith("_jpg")
                  ? "image/jpeg"
                  : "image/webp";

      const presigned = await presignAndPut({
        exerciseSlug: effectiveSlug,
        version,
        gender,
        assetType,
        contentType,
        body: file,
      });

      const assignKeys = (kind: "video_mp4" | "video_webm" | "thumb" | "poster", key: string, url: string) => {
        if (gender === "female") {
          if (kind === "video_webm") {
            setFemaleDemoVideoWebmKey(key);
            if (!femaleDemoVideoKey) setPreviewFemaleVideo(url);
          } else if (kind === "video_mp4") {
            setFemaleDemoVideoKey(key);
            setPreviewFemaleVideo(url);
          } else if (kind === "thumb") {
            setFemaleThumbnailKey(key);
            setPreviewFemaleThumb(url);
          } else {
            setFemalePosterKey(key);
          }
        } else {
          if (kind === "video_webm") {
            setDemoVideoWebmKey(key);
            if (!demoVideoKey) setPreviewMaleVideo(url);
          } else if (kind === "video_mp4") {
            setDemoVideoKey(key);
            setPreviewMaleVideo(url);
          } else if (kind === "thumb") {
            setThumbnailKey(key);
            setPreviewMaleThumb(url);
          } else {
            setPosterKey(key);
          }
        }
      };

      if (assetType === "demo_webm") {
        assignKeys("video_webm", presigned.objectKey, presigned.cdnUrl);
      } else if (slot === "video") {
        assignKeys("video_mp4", presigned.objectKey, presigned.cdnUrl);
      } else if (slot === "thumb") {
        assignKeys("thumb", presigned.objectKey, presigned.cdnUrl);
      } else {
        assignKeys("poster", presigned.objectKey, presigned.cdnUrl);
      }

      // Auto-scrape 1st frame as Thumbnail & Poster when uploading an MP4/WebM video
      let thumbNote = "";
      if (slot === "video" && autoCaptureThumb && assetType !== "demo_gif") {
        const frame = await captureFirstFrameBlob(file);
        if (frame) {
          const thumbRes = await presignAndPut({
            exerciseSlug: effectiveSlug,
            version,
            gender,
            assetType: frame.ext === "webp" ? "thumb_webp" : "thumb_png",
            contentType: frame.contentType,
            body: frame.blob,
          });
          assignKeys("thumb", thumbRes.objectKey, thumbRes.cdnUrl);
          assignKeys("poster", thumbRes.objectKey, thumbRes.cdnUrl);
          thumbNote = " + auto-captured 1st frame thumbnail!";
        }
      }

      setUploadStatus(
        `Uploaded ${gender === "female" ? "Female" : "Male"} asset (${presigned.objectKey})${thumbNote} Click Save Exercise to persist.`
      );
    } catch (err) {
      setFormError((err as Error).message);
    } finally {
      setUploadingSlot(null);
    }
  }

  async function handleS3Upload(slot: "video" | "thumb" | "poster", e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    await uploadExerciseFile(slot, file);
  }

  const toggleMetric = (m: string) => {
    setDefaultMetrics((prev) => {
      if (prev.includes(m)) {
        return prev.length > 1 ? prev.filter((x) => x !== m) : prev;
      }
      return [...prev, m];
    });
  };

  const parseCsv = (s: string) =>
    s
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean);

  const saveExercise = useMutation({
    mutationFn: () => {
      const payload = {
        name: name.trim(),
        slug: slug.trim() || undefined,
        category,
        equipment: equipment.trim() || null,
        primaryMuscles: parseCsv(primaryMuscles),
        secondaryMuscles: parseCsv(secondaryMuscles),
        defaultMetrics,
        thumbnailKey: thumbnailKey.trim() || null,
        posterKey: posterKey.trim() || null,
        demoVideoKey: demoVideoKey.trim() || null,
        demoVideoWebmKey: demoVideoWebmKey.trim() || null,
        femaleThumbnailKey: femaleThumbnailKey.trim() || null,
        femalePosterKey: femalePosterKey.trim() || null,
        femaleDemoVideoKey: femaleDemoVideoKey.trim() || null,
        femaleDemoVideoWebmKey: femaleDemoVideoWebmKey.trim() || null,
        youtubeUrl: youtubeUrl.trim() || null,
        instructions: instructions.trim() || null,
        isPublished,
      };
      if (modalMode === "edit" && editingId) {
        return apiFetch(`/api/platform/library/exercises/${editingId}`, {
          method: "PUT",
          body: JSON.stringify(payload),
        });
      }
      return apiFetch("/api/platform/library/exercises", {
        method: "POST",
        body: JSON.stringify(payload),
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["platform-exercises"] });
      setModalMode("closed");
      onNotice(
        modalMode === "edit"
          ? `Updated global exercise "${name.trim()}".`
          : `Added "${name.trim()}" to the global exercise library.`
      );
    },
    onError: (err: Error) => setFormError(err.message),
  });

  const deleteExercise = useMutation({
    mutationFn: (ex: GlobalExerciseRow) =>
      apiFetch(`/api/platform/library/exercises/${ex.id}`, { method: "DELETE" }),
    onSuccess: (_res, ex) => {
      qc.invalidateQueries({ queryKey: ["platform-exercises"] });
      setModalMode("closed");
      onNotice(`Deleted "${ex.name}" from the global library.`);
    },
    onError: (err: Error) => setFormError(err.message),
  });

  const togglePublish = useMutation({
    mutationFn: (ex: GlobalExerciseRow) =>
      apiFetch(`/api/platform/library/exercises/${ex.id}`, {
        method: "PUT",
        body: JSON.stringify({ isPublished: !ex.is_published }),
      }),
    onSuccess: (_res, ex) => {
      qc.invalidateQueries({ queryKey: ["platform-exercises"] });
      onNotice(
        ex.is_published
          ? `Unpublished "${ex.name}" (hidden from trainers).`
          : `Published "${ex.name}" to all trainers.`
      );
    },
  });

  const exercises = data?.exercises ?? [];
  const filtered = exercises.filter((ex) => {
    if (catFilter !== "all" && ex.category !== catFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      ex.name.toLowerCase().includes(q) ||
      ex.slug.toLowerCase().includes(q) ||
      (ex.equipment ?? "").toLowerCase().includes(q) ||
      ex.primary_muscles.some((m) => m.toLowerCase().includes(q))
    );
  });

  // Active tab media fields
  const activeVideoKey = mediaGender === "female" ? femaleDemoVideoKey : demoVideoKey;
  const setActiveVideoKey = mediaGender === "female" ? setFemaleDemoVideoKey : setDemoVideoKey;
  const activeThumbKey = mediaGender === "female" ? femaleThumbnailKey : thumbnailKey;
  const setActiveThumbKey = mediaGender === "female" ? setFemaleThumbnailKey : setThumbnailKey;
  const activePosterKey = mediaGender === "female" ? femalePosterKey : posterKey;
  const setActivePosterKey = mediaGender === "female" ? setFemalePosterKey : setPosterKey;
  const activeWebmKey = mediaGender === "female" ? femaleDemoVideoWebmKey : demoVideoWebmKey;
  const setActiveWebmKey = mediaGender === "female" ? setFemaleDemoVideoWebmKey : setDemoVideoWebmKey;
  const activePreviewVideo = mediaGender === "female" ? previewFemaleVideo : previewMaleVideo;
  const activePreviewThumb = mediaGender === "female" ? previewFemaleThumb : previewMaleThumb;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold tracking-tight">Global Exercise Library</h2>
          <p className="text-sm text-on-surface-secondary">
            Shared exercises, Male/Female CloudFront animations, auto-captured thumbnails, and YouTube technique demos.
          </p>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="h-10 px-5 rounded-full bg-primary hover:bg-primary-hover text-on-primary text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer self-start md:self-auto"
        >
          <Icon name="add" size={18} />
          <span>Add Global Exercise</span>
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCatFilter(cat)}
              className={`h-8 px-3.5 rounded-full text-xs font-semibold capitalize transition-colors cursor-pointer ${
                catFilter === cat
                  ? "bg-primary text-on-primary"
                  : "bg-surface-card border border-outline-subtle text-on-surface-secondary hover:text-on-surface"
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Icon
            name="search"
            size={18}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-on-surface-muted"
          />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search exercise, muscle, gear…"
            className="w-full h-10 pl-10 pr-3.5 rounded-full bg-surface-card border border-outline-subtle text-sm focus:border-primary outline-none"
          />
        </div>
      </div>

      {/* Exercise Cards Grid */}
      {isLoading ? (
        <div className="p-10 text-center text-sm text-on-surface-muted">Loading exercise library…</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((ex) => (
            <article
              key={ex.id}
              className={`bg-surface-card border rounded-[20px] p-4 flex flex-col gap-3 ${
                ex.is_published ? "border-outline-subtle" : "border-warning/40 opacity-80"
              }`}
            >
              <div className="flex items-start gap-3.5">
                <div className="w-16 h-16 rounded-2xl bg-surface-media-stage shrink-0 overflow-hidden flex items-center justify-center border border-outline-subtle">
                  {ex.thumbnailUrl ? (
                    <img src={ex.thumbnailUrl} alt={ex.name} className="w-full h-full object-contain p-1" />
                  ) : ex.femaleThumbnailUrl ? (
                    <img src={ex.femaleThumbnailUrl} alt={ex.name} className="w-full h-full object-contain p-1" />
                  ) : ex.youtubeThumbUrl ? (
                    <img src={ex.youtubeThumbUrl} alt={ex.name} className="w-full h-full object-cover" />
                  ) : (
                    <Icon name="fitness_center" size={26} className="text-[#111112]/40" />
                  )}
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-full bg-surface-card-elevated text-[10px] font-semibold uppercase tracking-wider text-on-surface-secondary">
                      {ex.category}
                    </span>
                    {!ex.is_published && (
                      <span className="px-2 py-0.5 rounded-full bg-warning/20 text-warning text-[10px] font-semibold uppercase">
                        Draft
                      </span>
                    )}
                  </div>
                  <h3 className="font-semibold text-base mt-1 truncate">{ex.name}</h3>
                  <div className="text-xs text-on-surface-muted truncate">
                    {ex.equipment || "Bodyweight / Any"} ·{" "}
                    {ex.primary_muscles.length ? ex.primary_muscles.join(", ") : "General"}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span
                  className={`px-2.5 py-0.5 rounded-full font-medium inline-flex items-center gap-1 ${
                    ex.demo_video_key
                      ? "bg-primary-tint text-primary"
                      : "bg-surface-card-elevated text-on-surface-muted"
                  }`}
                >
                  <Icon name="male" size={13} />
                  <span>{ex.demo_video_key ? "Male Video" : "No Male"}</span>
                </span>
                <span
                  className={`px-2.5 py-0.5 rounded-full font-medium inline-flex items-center gap-1 ${
                    ex.female_demo_video_key
                      ? "bg-primary-tint text-primary"
                      : "bg-surface-card-elevated text-on-surface-muted"
                  }`}
                >
                  <Icon name="female" size={13} />
                  <span>{ex.female_demo_video_key ? "Female Video" : "No Female"}</span>
                </span>
                {ex.youtube_video_id && (
                  <span className="px-2.5 py-0.5 rounded-full font-medium inline-flex items-center gap-1 bg-info/15 text-info">
                    <Icon name="smart_display" size={13} />
                    <span>YT</span>
                  </span>
                )}
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-outline-subtle">
                <button
                  type="button"
                  onClick={() => togglePublish.mutate(ex)}
                  className="text-xs font-medium text-on-surface-secondary hover:text-on-surface cursor-pointer"
                >
                  {ex.is_published ? "Unpublish" : "Publish"}
                </button>
                <button
                  type="button"
                  onClick={() => openEdit(ex)}
                  className="h-8 px-3.5 rounded-full bg-surface-card-elevated hover:bg-primary hover:text-on-primary border border-outline-subtle text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <Icon name="edit" size={14} />
                  <span>Edit Exercise</span>
                </button>
              </div>
            </article>
          ))}
          {filtered.length === 0 && (
            <div className="col-span-full bg-surface-card border border-outline-subtle rounded-[20px] p-10 text-center text-sm text-on-surface-muted">
              No exercises found. Click &ldquo;Add Global Exercise&rdquo; to create your first one.
            </div>
          )}
        </div>
      )}

      {/* Add / Edit Global Exercise Modal */}
      <ModalDialog
        open={modalMode !== "closed"}
        onClose={() => setModalMode("closed")}
        title={modalMode === "edit" ? "Edit Global Exercise" : "Add Global Exercise"}
        maxWidthClass="max-w-2xl"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveExercise.mutate();
          }}
          className="flex flex-col gap-4"
        >
          {formError && (
            <div className="p-3 rounded-xl bg-destructive-tint border border-destructive/40 text-destructive text-xs">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium text-on-surface-secondary">Exercise Name</span>
              <input
                required
                placeholder="e.g. Barbell Back Squat"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium text-on-surface-secondary">Slug (optional)</span>
              <input
                placeholder="barbell-back-squat"
                value={slug}
                onChange={(e) => setSlug(e.target.value.toLowerCase())}
                className="h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 font-mono text-sm"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium text-on-surface-secondary">Category</span>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as GlobalExerciseRow["category"])}
                className="h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm capitalize"
              >
                <option value="strength">Strength</option>
                <option value="mobility">Mobility</option>
                <option value="cardio">Cardio</option>
                <option value="rehab">Rehab</option>
                <option value="core">Core</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium text-on-surface-secondary">Equipment</span>
              <input
                placeholder="e.g. Barbell, Dumbbell, Cable, Bodyweight"
                value={equipment}
                onChange={(e) => setEquipment(e.target.value)}
                className="h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium text-on-surface-secondary">
                Primary Muscles (comma separated)
              </span>
              <input
                placeholder="Quads, Glutes"
                value={primaryMuscles}
                onChange={(e) => setPrimaryMuscles(e.target.value)}
                className="h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium text-on-surface-secondary">
                Secondary Muscles (comma separated)
              </span>
              <input
                placeholder="Hamstrings, Core"
                value={secondaryMuscles}
                onChange={(e) => setSecondaryMuscles(e.target.value)}
                className="h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm"
              />
            </label>
          </div>

          <div>
            <span className="text-xs font-medium text-on-surface-secondary block mb-1.5">
              Default Tracking Metrics
            </span>
            <div className="flex flex-wrap gap-2">
              {METRIC_OPTIONS.map((m) => {
                const active = defaultMetrics.includes(m);
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => toggleMetric(m)}
                    className={`h-8 px-3 rounded-full text-xs font-semibold uppercase tracking-wide cursor-pointer border ${
                      active
                        ? "bg-primary-tint text-primary border-primary-border"
                        : "bg-surface-input text-on-surface-muted border-outline-subtle"
                    }`}
                  >
                    {m}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Media Section with Male (Default) / Female Tabs */}
          <div className="border-t border-outline-subtle pt-3 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-on-surface-muted">
                Animations (AWS S3 / CloudFront CDN)
              </div>

              {/* Male / Female Segmented Switch */}
              <div className="inline-flex rounded-full bg-surface-input p-1 border border-outline-subtle">
                <button
                  type="button"
                  onClick={() => setMediaGender("male")}
                  className={`h-7 px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                    mediaGender === "male"
                      ? "bg-primary text-on-primary"
                      : "text-on-surface-secondary hover:text-on-surface"
                  }`}
                >
                  <Icon name="male" size={14} />
                  <span>Male (Default)</span>
                  {demoVideoKey && <span className="w-1.5 h-1.5 rounded-full bg-current opacity-80" />}
                </button>
                <button
                  type="button"
                  onClick={() => setMediaGender("female")}
                  className={`h-7 px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                    mediaGender === "female"
                      ? "bg-primary text-on-primary"
                      : "text-on-surface-secondary hover:text-on-surface"
                  }`}
                >
                  <Icon name="female" size={14} />
                  <span>Female</span>
                  {femaleDemoVideoKey && <span className="w-1.5 h-1.5 rounded-full bg-current opacity-80" />}
                </button>
              </div>
            </div>

            {/* One-Click Upload + Drag-and-Drop Zone for Active Gender Tab */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDraggingVideo(true);
              }}
              onDragLeave={() => setDraggingVideo(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDraggingVideo(false);
                const dropped = e.dataTransfer.files?.[0];
                if (!dropped) return;
                const isImage =
                  dropped.type.startsWith("image/") && dropped.type !== "image/gif";
                void uploadExerciseFile(isImage ? "thumb" : "video", dropped);
              }}
              className={`p-3.5 rounded-2xl border flex flex-col gap-3 transition-colors ${
                draggingVideo
                  ? "bg-primary-tint/50 border-primary border-dashed"
                  : "bg-surface-card-elevated border-outline-subtle"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <label className="h-9 px-4 rounded-full bg-primary hover:bg-primary-hover text-on-primary text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer">
                    <Icon name="video_call" size={16} />
                    <span>
                      {uploadingSlot === "video"
                        ? "Uploading & Capturing Frame…"
                        : `Upload ${mediaGender === "female" ? "Female" : "Male"} MP4`}
                    </span>
                    <input
                      type="file"
                      onChange={(e) => void handleS3Upload("video", e)}
                      disabled={uploadingSlot !== null}
                      className="sr-only"
                    />
                  </label>
                  <label className="h-9 px-3.5 rounded-full bg-surface-card hover:bg-surface-card-header border border-outline text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer">
                    <Icon name="image" size={15} />
                    <span>{uploadingSlot === "thumb" ? "Uploading…" : "Custom Thumbnail"}</span>
                    <input
                      type="file"
                      onChange={(e) => void handleS3Upload("thumb", e)}
                      disabled={uploadingSlot !== null}
                      className="sr-only"
                    />
                  </label>
                  <label className="h-9 px-3 rounded-full bg-surface-card hover:bg-surface-card-header border border-outline text-xs font-semibold inline-flex items-center gap-1 cursor-pointer">
                    <Icon name="photo" size={15} />
                    <span>{uploadingSlot === "poster" ? "Uploading…" : "Poster"}</span>
                    <input
                      type="file"
                      onChange={(e) => void handleS3Upload("poster", e)}
                      disabled={uploadingSlot !== null}
                      className="sr-only"
                    />
                  </label>
                </div>
                <span className="text-[11px] text-on-surface-muted">
                  or drag &amp; drop an MP4 right here
                </span>
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-on-surface-secondary cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoCaptureThumb}
                  onChange={(e) => setAutoCaptureThumb(e.target.checked)}
                  className="rounded border-outline bg-surface-input"
                />
                <span>Automatically capture 1st frame of MP4/WebM as Thumbnail &amp; Poster</span>
              </label>

              {uploadStatus && (
                <div className="p-2.5 rounded-xl bg-success-tint border border-success/30 text-success text-xs">
                  {uploadStatus}
                </div>
              )}

              {(activePreviewVideo || activePreviewThumb) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {activePreviewVideo && (
                    <div className="flex flex-col gap-1">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-on-surface-muted">
                        {mediaGender === "female" ? "Female" : "Male"} CloudFront Preview
                      </span>
                      <div className="rounded-xl overflow-hidden bg-surface-media-stage aspect-video flex items-center justify-center">
                        {activePreviewVideo.endsWith(".gif") ? (
                          <img src={activePreviewVideo} alt={name} className="w-full h-full object-contain" />
                        ) : (
                          <video
                            key={activePreviewVideo}
                            src={activePreviewVideo}
                            autoPlay
                            loop
                            muted
                            playsInline
                            controls
                            className="w-full h-full object-contain"
                          />
                        )}
                      </div>
                    </div>
                  )}
                  {activePreviewThumb && (
                    <div className="flex flex-col gap-1">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-on-surface-muted">
                        {mediaGender === "female" ? "Female" : "Male"} Thumbnail
                      </span>
                      <div className="rounded-xl overflow-hidden bg-surface-media-stage aspect-video flex items-center justify-center p-2">
                        <img
                          src={activePreviewThumb}
                          alt={name}
                          className="max-h-full max-w-full object-contain"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] font-medium text-on-surface-secondary">
                    {mediaGender === "female" ? "Female" : "Male"} Animation Key
                  </span>
                  <input
                    placeholder={
                      mediaGender === "female"
                        ? "exercises/back-squat/female/v1/demo.mp4"
                        : "exercises/back-squat/v1/demo.mp4"
                    }
                    value={activeVideoKey}
                    onChange={(e) => setActiveVideoKey(e.target.value)}
                    className="h-9 rounded-xl bg-surface-input border border-outline-subtle px-3 font-mono text-xs"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] font-medium text-on-surface-secondary">
                    {mediaGender === "female" ? "Female" : "Male"} Thumbnail Key
                  </span>
                  <input
                    placeholder={
                      mediaGender === "female"
                        ? "exercises/back-squat/female/v1/thumb.webp"
                        : "exercises/back-squat/v1/thumb.webp"
                    }
                    value={activeThumbKey}
                    onChange={(e) => setActiveThumbKey(e.target.value)}
                    className="h-9 rounded-xl bg-surface-input border border-outline-subtle px-3 font-mono text-xs"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] font-medium text-on-surface-secondary">Poster Key (optional)</span>
                  <input
                    value={activePosterKey}
                    onChange={(e) => setActivePosterKey(e.target.value)}
                    className="h-9 rounded-xl bg-surface-input border border-outline-subtle px-3 font-mono text-xs"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] font-medium text-on-surface-secondary">WebM Key (optional)</span>
                  <input
                    value={activeWebmKey}
                    onChange={(e) => setActiveWebmKey(e.target.value)}
                    className="h-9 rounded-xl bg-surface-input border border-outline-subtle px-3 font-mono text-xs"
                  />
                </label>
              </div>
            </div>

            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium text-on-surface-secondary">
                YouTube Technique Video URL (optional)
              </span>
              <input
                placeholder="https://www.youtube.com/watch?v=..."
                value={youtubeUrl}
                onChange={(e) => setYoutubeUrl(e.target.value)}
                className="h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 font-mono text-xs"
              />
            </label>
          </div>

          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-on-surface-secondary">
              Execution Instructions / Coaching Cues
            </span>
            <textarea
              rows={3}
              placeholder="Step-by-step setup and movement cues…"
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              className="rounded-xl bg-surface-input border border-outline-subtle p-3 text-sm"
            />
          </label>

          <label className="inline-flex items-center gap-2 text-xs text-on-surface-secondary cursor-pointer">
            <input
              type="checkbox"
              checked={isPublished}
              onChange={(e) => setIsPublished(e.target.checked)}
              className="rounded border-outline bg-surface-input"
            />
            <span>Published (visible to all trainers in their exercise library)</span>
          </label>

          <div className="flex items-center justify-between gap-3 pt-2 border-t border-outline-subtle">
            {modalMode === "edit" && editingId ? (
              <button
                type="button"
                onClick={() => {
                  const ex = exercises.find((x) => x.id === editingId);
                  if (ex && window.confirm(`Delete "${ex.name}" permanently?`)) {
                    deleteExercise.mutate(ex);
                  }
                }}
                disabled={deleteExercise.isPending}
                className="h-10 px-4 rounded-full bg-destructive-tint text-destructive border border-destructive/30 text-xs font-semibold cursor-pointer"
              >
                Delete Exercise
              </button>
            ) : (
              <span />
            )}

            <button
              type="submit"
              disabled={saveExercise.isPending}
              className="h-10 px-6 rounded-full bg-primary hover:bg-primary-hover text-on-primary text-sm font-semibold cursor-pointer"
            >
              {saveExercise.isPending
                ? "Saving…"
                : modalMode === "edit"
                  ? "Save Exercise"
                  : "Create Exercise"}
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
