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

interface TrainerSubmissionRow extends GlobalExerciseRow {
  trainerBusinessName: string;
  trainerSlug: string;
  submittedAt: string;
}

interface AiAnimationConfigResponse {
  geminiConfigured: boolean;
  textModel: string;
  veoModel: string;
  config: {
    maleCharacterKey: string | null;
    maleCharacterUrl: string | null;
    femaleCharacterKey: string | null;
    femaleCharacterUrl: string | null;
    promptTemplate: string;
    aspectRatio: "16:9" | "9:16";
    durationSeconds: number;
  };
}

interface AutofillSuggestion {
  category: GlobalExerciseRow["category"];
  equipment: string;
  primaryMuscles: string[];
  secondaryMuscles: string[];
  defaultMetrics: Array<"reps" | "weight" | "time" | "rir" | "distance">;
  instructions: string;
  defaultCoachCue: string;
}

type MediaGender = "male" | "female";

const CATEGORIES = ["all", "strength", "mobility", "cardio", "rehab", "core"] as const;
const METRIC_OPTIONS = ["reps", "weight", "time", "rir", "distance"] as const;

/**
 * Extracts the first visible frame from a video File or Blob using an offscreen <video> + <canvas>.
 * Returns a compressed WebP (or PNG fallback on Safari) Blob ready to upload as the exercise thumbnail.
 */
async function captureFirstFrameBlob(file: Blob): Promise<{ blob: Blob; ext: "webp" | "png"; contentType: string } | null> {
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

  // AI Character Studio & Veo state
  const [aiStudioOpen, setAiStudioOpen] = useState(false);
  const [aiPromptTemplate, setAiPromptTemplate] = useState("");
  const [aiAspectRatio, setAiAspectRatio] = useState<"16:9" | "9:16">("16:9");
  const [aiDurationSec, setAiDurationSec] = useState(6);
  const [uploadingChar, setUploadingChar] = useState<MediaGender | null>(null);
  const [veoStatus, setVeoStatus] = useState<string | null>(null);
  const [veoError, setVeoError] = useState<string | null>(null);
  const [veoRunning, setVeoRunning] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ["platform-exercises"],
    queryFn: () => apiFetch<{ exercises: GlobalExerciseRow[] }>("/api/platform/library/exercises"),
  });

  const { data: submissionsData } = useQuery({
    queryKey: ["platform-exercise-submissions"],
    queryFn: () => apiFetch<{ submissions: TrainerSubmissionRow[] }>("/api/platform/library/submissions"),
  });

  const { data: aiConfigData } = useQuery({
    queryKey: ["platform-ai-animation-config"],
    queryFn: () => apiFetch<AiAnimationConfigResponse>("/api/platform/ai/animation-config"),
  });

  React.useEffect(() => {
    if (aiConfigData?.config) {
      setAiPromptTemplate(aiConfigData.config.promptTemplate);
      setAiAspectRatio(aiConfigData.config.aspectRatio);
      setAiDurationSec(aiConfigData.config.durationSeconds);
    }
  }, [aiConfigData?.config.promptTemplate, aiConfigData?.config.aspectRatio, aiConfigData?.config.durationSeconds]);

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

  const approveSubmission = useMutation({
    mutationFn: (sub: TrainerSubmissionRow) =>
      apiFetch(`/api/platform/library/submissions/${sub.id}/approve`, { method: "POST" }),
    onSuccess: (_res, sub) => {
      qc.invalidateQueries({ queryKey: ["platform-exercises"] });
      qc.invalidateQueries({ queryKey: ["platform-exercise-submissions"] });
      onNotice(`Approved "${sub.name}" and promoted it to the Global Exercise DB!`);
    },
  });

  const dismissSubmission = useMutation({
    mutationFn: (sub: TrainerSubmissionRow) =>
      apiFetch(`/api/platform/library/submissions/${sub.id}/dismiss`, { method: "POST" }),
    onSuccess: (_res, sub) => {
      qc.invalidateQueries({ queryKey: ["platform-exercise-submissions"] });
      onNotice(`Dismissed submission "${sub.name}" (remains private in the trainer's studio).`);
    },
  });

  const aiAutofill = useMutation({
    mutationFn: () =>
      apiFetch<{ suggestion: AutofillSuggestion }>("/api/ai/exercise-autofill", {
        method: "POST",
        body: JSON.stringify({
          name: name.trim(),
          equipment: equipment.trim() || null,
          category,
        }),
      }),
    onSuccess: ({ suggestion }) => {
      setFormError(null);
      setCategory(suggestion.category);
      if (suggestion.equipment) setEquipment(suggestion.equipment);
      if (suggestion.primaryMuscles.length) setPrimaryMuscles(suggestion.primaryMuscles.join(", "));
      if (suggestion.secondaryMuscles.length) setSecondaryMuscles(suggestion.secondaryMuscles.join(", "));
      if (suggestion.defaultMetrics.length) setDefaultMetrics(suggestion.defaultMetrics);
      if (suggestion.instructions) setInstructions(suggestion.instructions);
      setUploadStatus("Gemini AI pre-filled muscles, equipment, metrics, and step-by-step instructions.");
    },
    onError: (err: Error) => setFormError(err.message),
  });

  const saveAiConfig = useMutation({
    mutationFn: (patch: Record<string, unknown>) =>
      apiFetch("/api/platform/ai/animation-config", {
        method: "PUT",
        body: JSON.stringify(patch),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["platform-ai-animation-config"] });
      onNotice("Saved AI Character Styles & Veo prompt configuration.");
    },
  });

  async function handleCharacterUpload(gender: MediaGender, e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploadingChar(gender);
    try {
      const contentType =
        file.type === "image/jpeg" || file.type === "image/webp" ? file.type : "image/png";
      const presigned = await apiFetch<{ uploadUrl: string; objectKey: string; cdnUrl: string }>(
        "/api/platform/ai/character-upload-url",
        {
          method: "POST",
          body: JSON.stringify({ gender, contentType }),
        }
      );
      const putRes = await fetch(presigned.uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": contentType },
        body: file,
      });
      if (!putRes.ok) throw new Error(`S3 upload failed (${putRes.status})`);
      await saveAiConfig.mutateAsync(
        gender === "female"
          ? { femaleCharacterKey: presigned.objectKey }
          : { maleCharacterKey: presigned.objectKey }
      );
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Character upload failed");
    } finally {
      setUploadingChar(null);
    }
  }

  async function captureThumbnailFromVideoKey(
    videoKey: string,
    effectiveSlug: string,
    gender: MediaGender,
    persistToExerciseId: string | null
  ): Promise<{ objectKey: string; cdnUrl: string } | null> {
    const resp = await fetch(
      `/api/platform/library/media-proxy?key=${encodeURIComponent(videoKey)}`,
      { credentials: "include" }
    );
    if (!resp.ok) return null;
    const blob = await resp.blob();
    if (!blob || blob.size === 0) return null;
    const frame = await captureFirstFrameBlob(blob);
    if (!frame) return null;

    const version = `v${Math.floor(Date.now() / 1000)}`;
    const thumbRes = await presignAndPut({
      exerciseSlug: effectiveSlug,
      version,
      gender,
      assetType: frame.ext === "webp" ? "thumb_webp" : "thumb_png",
      contentType: frame.contentType,
      body: frame.blob,
    });

    if (gender === "female") {
      setFemaleThumbnailKey(thumbRes.objectKey);
      setFemalePosterKey(thumbRes.objectKey);
      setPreviewFemaleThumb(thumbRes.cdnUrl);
    } else {
      setThumbnailKey(thumbRes.objectKey);
      setPosterKey(thumbRes.objectKey);
      setPreviewMaleThumb(thumbRes.cdnUrl);
    }

    if (persistToExerciseId) {
      await apiFetch(`/api/platform/library/exercises/${persistToExerciseId}`, {
        method: "PUT",
        body: JSON.stringify(
          gender === "female"
            ? { femaleThumbnailKey: thumbRes.objectKey, femalePosterKey: thumbRes.objectKey }
            : { thumbnailKey: thumbRes.objectKey, posterKey: thumbRes.objectKey }
        ),
      });
    }
    return thumbRes;
  }

  async function handleCaptureFrameFromExistingVideo() {
    if (!activeVideoKey) return;
    const effectiveSlug =
      (slug.trim() ||
        name
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "")) ||
      "exercise";
    setFormError(null);
    setUploadingSlot("thumb");
    setUploadStatus("Extracting 1st frame from demo video…");
    try {
      const captured = await captureThumbnailFromVideoKey(
        activeVideoKey,
        effectiveSlug,
        mediaGender,
        editingId
      );
      if (!captured) {
        throw new Error("Could not decode video frame in this browser. Try uploading a custom thumbnail image.");
      }
      setUploadStatus(`Captured & uploaded ${mediaGender} thumbnail (${captured.objectKey})!`);
      qc.invalidateQueries({ queryKey: ["platform-exercises"] });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Thumbnail capture failed");
      setUploadStatus(null);
    } finally {
      setUploadingSlot(null);
    }
  }

  async function handleGenerateVeoVideo() {
    if (!name.trim()) {
      setFormError("Enter an Exercise Name before generating a demo video.");
      return;
    }
    const effectiveSlug =
      (slug.trim() ||
        name
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "")) ||
      "exercise";

    setFormError(null);
    setVeoError(null);
    setVeoRunning(true);
    setVeoStatus(`Starting Gemini video generation (${mediaGender} character style)…`);

    try {
      const started = await apiFetch<{ jobId: string; usedCharacterReference: boolean }>(
        "/api/platform/ai/generate-video",
        {
          method: "POST",
          body: JSON.stringify({
            exerciseId: editingId,
            exerciseName: name.trim(),
            exerciseSlug: effectiveSlug,
            equipment: equipment.trim() || null,
            instructions: instructions.trim() || null,
            gender: mediaGender,
          }),
        }
      );

      setVeoStatus(
        started.usedCharacterReference
          ? `Generating ${mediaGender} animation with your saved character style (typically 45–90s)…`
          : `Generating ${mediaGender} animation from prompt (upload a character style in AI Studio for consistent characters)…`
      );

      for (let attempt = 0; attempt < 40; attempt++) {
        await new Promise((r) => setTimeout(r, 4000));
        const job = await apiFetch<{
          status: "running" | "completed" | "failed";
          error?: string;
          objectKey?: string;
          cdnUrl?: string;
          thumbKey?: string | null;
          thumbUrl?: string | null;
        }>(`/api/platform/ai/video-jobs/${started.jobId}`);

        if (job.status === "failed") {
          throw new Error(job.error || "Veo video generation failed");
        }
        if (job.status === "completed" && job.objectKey && job.cdnUrl) {
          if (mediaGender === "female") {
            setFemaleDemoVideoKey(job.objectKey);
            setPreviewFemaleVideo(job.cdnUrl);
          } else {
            setDemoVideoKey(job.objectKey);
            setPreviewMaleVideo(job.cdnUrl);
          }

          let thumbNote = "";
          if (job.thumbKey && job.thumbUrl) {
            if (mediaGender === "female") {
              setFemaleThumbnailKey(job.thumbKey);
              setFemalePosterKey(job.thumbKey);
              setPreviewFemaleThumb(job.thumbUrl);
            } else {
              setThumbnailKey(job.thumbKey);
              setPosterKey(job.thumbKey);
              setPreviewMaleThumb(job.thumbUrl);
            }
            thumbNote = " + auto-captured thumbnail!";
          } else if (autoCaptureThumb) {
            setVeoStatus(`Video uploaded! Extracting 1st-frame thumbnail for ${mediaGender} demo…`);
            try {
              const captured = await captureThumbnailFromVideoKey(
                job.objectKey,
                effectiveSlug,
                mediaGender,
                editingId
              );
              if (captured) {
                thumbNote = " + auto-captured thumbnail!";
              }
            } catch {
              // Non-fatal: video is already saved; admin can click Capture Frame manually
            }
          }

          setVeoStatus(`Generated & uploaded ${mediaGender} Demo video${thumbNote}`);
          qc.invalidateQueries({ queryKey: ["platform-exercises"] });
          return;
        }
      }
      throw new Error("Video generation timed out. Check Veo quota/billing and try again.");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Veo video generation failed";
      setFormError(msg);
      setVeoError(msg);
      setVeoStatus(null);
    } finally {
      setVeoRunning(false);
    }
  }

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
            Shared exercises, Male/Female Demo animations, auto-captured thumbnails, and YouTube technique videos.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start md:self-auto">
          <button
            type="button"
            onClick={() => setAiStudioOpen(true)}
            className="h-10 px-4 rounded-full bg-surface-card hover:bg-surface-card-elevated border border-outline-subtle text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Icon name="auto_awesome" size={17} className="text-primary" />
            <span>AI Character Styles</span>
          </button>
          <button
            type="button"
            onClick={openNew}
            className="h-10 px-5 rounded-full bg-primary hover:bg-primary-hover text-on-primary text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Icon name="add" size={18} />
            <span>Add Global Exercise</span>
          </button>
        </div>
      </div>

      {/* Trainer Custom Exercise Submissions Queue */}
      {(submissionsData?.submissions.length ?? 0) > 0 && (
        <section className="bg-primary-tint/30 border border-primary-border rounded-[20px] p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Icon name="public" size={18} className="text-primary" />
              <h3 className="text-sm font-bold">
                Trainer Exercise DB Submissions ({submissionsData!.submissions.length})
              </h3>
            </div>
            <span className="text-[11px] text-on-surface-secondary">
              Approve to promote into the global library for all studios
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {submissionsData!.submissions.map((sub) => (
              <div
                key={sub.id}
                className="bg-surface-card border border-outline-subtle rounded-2xl p-3.5 flex flex-col gap-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-sm truncate">{sub.name}</div>
                    <div className="text-[11px] text-on-surface-muted capitalize">
                      Submitted by {sub.trainerBusinessName} · {sub.category}
                      {sub.equipment ? ` · ${sub.equipment}` : ""}
                    </div>
                  </div>
                </div>
                {sub.instructions && (
                  <p className="text-xs text-on-surface-secondary line-clamp-2">{sub.instructions}</p>
                )}
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={approveSubmission.isPending}
                    onClick={() => approveSubmission.mutate(sub)}
                    className="h-8 px-3.5 rounded-full bg-primary text-on-primary text-xs font-semibold cursor-pointer"
                  >
                    Approve &amp; Add to Global DB
                  </button>
                  <button
                    type="button"
                    disabled={dismissSubmission.isPending}
                    onClick={() => dismissSubmission.mutate(sub)}
                    className="h-8 px-3 rounded-full bg-surface-card-elevated border border-outline-subtle text-xs font-semibold text-on-surface-secondary hover:text-destructive cursor-pointer"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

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
            <div className="flex flex-col gap-1">
              <span className="text-xs font-medium text-on-surface-secondary">Exercise Name</span>
              <div className="flex gap-1.5">
                <input
                  required
                  placeholder="e.g. Barbell Back Squat"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="flex-1 min-w-0 h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm"
                />
                <button
                  type="button"
                  disabled={name.trim().length < 2 || aiAutofill.isPending}
                  onClick={() => aiAutofill.mutate()}
                  title="Pre-fill muscles, equipment, metrics & instructions with Gemini"
                  className="h-10 px-3 rounded-xl bg-primary-tint border border-primary-border text-primary text-xs font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-45 hover:bg-primary hover:text-on-primary transition-colors"
                >
                  <Icon name="auto_awesome" size={15} />
                  <span>{aiAutofill.isPending ? "…" : "AI Fill"}</span>
                </button>
              </div>
            </div>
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
                Demo Animations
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
                  {activeVideoKey && (
                    <button
                      type="button"
                      onClick={() => void handleCaptureFrameFromExistingVideo()}
                      disabled={uploadingSlot !== null || veoRunning}
                      title="Extract the 1st frame of the current demo video as Thumbnail & Poster"
                      className="h-9 px-3 rounded-full bg-surface-card hover:bg-surface-card-header border border-outline text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-45"
                    >
                      <Icon name="photo_camera" size={15} className="text-primary" />
                      <span>Capture Frame</span>
                    </button>
                  )}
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
                  <button
                    type="button"
                    onClick={() => void handleGenerateVeoVideo()}
                    disabled={veoRunning || uploadingSlot !== null || name.trim().length < 2}
                    className="h-9 px-3.5 rounded-full bg-primary-tint hover:bg-primary hover:text-on-primary border border-primary-border text-primary text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45 transition-colors"
                  >
                    <Icon name="auto_awesome" size={15} />
                    <span>
                      {veoRunning
                        ? "Generating (AI)…"
                        : `Auto-Generate ${mediaGender === "female" ? "Female" : "Male"} (AI)`}
                    </span>
                  </button>
                </div>
                <span className="text-[11px] text-on-surface-muted">
                  or drag &amp; drop an MP4 right here
                </span>
              </div>

              {veoStatus && (
                <div className="p-2.5 rounded-xl bg-primary-tint/50 border border-primary-border text-primary text-xs">
                  {veoStatus}
                </div>
              )}
              {veoError && (
                <div className="p-2.5 rounded-xl bg-destructive-tint border border-destructive/40 text-destructive text-xs break-words">
                  {veoError}
                </div>
              )}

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
                        {mediaGender === "female" ? "Female" : "Male"} Demo Preview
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

      {/* AI Character Styles & Video Prompt Studio Modal */}
      <ModalDialog
        open={aiStudioOpen}
        onClose={() => setAiStudioOpen(false)}
        title="AI Character Styles & Demo Video Studio"
        maxWidthClass="max-w-2xl"
      >
        <div className="flex flex-col gap-4">
          <div
            className={`p-3 rounded-xl border text-xs flex items-center justify-between gap-2 ${
              aiConfigData?.geminiConfigured
                ? "bg-success-tint border-success/30 text-success"
                : "bg-warning/15 border-warning/40 text-warning"
            }`}
          >
            <span>
              {aiConfigData?.geminiConfigured
                ? `Gemini API connected · Text: ${aiConfigData.textModel} · Video: ${aiConfigData.veoModel}`
                : "GEMINI_API_KEY is not set in your server .env yet. Add GEMINI_API_KEY=... and restart trainengine-api."}
            </span>
          </div>

          <p className="text-xs text-on-surface-secondary leading-relaxed">
            Upload your <strong>2 reference character style images</strong> (Male &amp; Female) once. Whenever you click{" "}
            <strong>Auto-Generate (AI)</strong> on any exercise, TrainEngine sends the matching character style + your prompt template below to Gemini ({aiConfigData?.veoModel || "gemini-omni-1.2-flash"}) and saves the finished MP4 directly as the exercise Demo video.
          </p>

          {/* 2 Character Reference Upload Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {(
              [
                {
                  gender: "male" as const,
                  label: "Male Character Style (Default)",
                  url: aiConfigData?.config.maleCharacterUrl ?? null,
                },
                {
                  gender: "female" as const,
                  label: "Female Character Style",
                  url: aiConfigData?.config.femaleCharacterUrl ?? null,
                },
              ]
            ).map((slot) => (
              <div
                key={slot.gender}
                className="rounded-2xl bg-surface-card-elevated border border-outline-subtle p-3.5 flex flex-col gap-2.5"
              >
                <div className="text-xs font-semibold">{slot.label}</div>
                <div className="aspect-[16/10] rounded-xl bg-surface-media-stage overflow-hidden flex items-center justify-center border border-outline-subtle">
                  {slot.url ? (
                    <img src={slot.url} alt={slot.label} className="w-full h-full object-contain" />
                  ) : (
                    <span className="text-xs text-on-surface-muted px-3 text-center">
                      Upload your saved {slot.gender} character PNG/JPG
                    </span>
                  )}
                </div>
                <label className="h-9 px-3 rounded-full bg-surface-card hover:bg-primary hover:text-on-primary border border-outline text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors">
                  <Icon name="upload" size={15} />
                  <span>
                    {uploadingChar === slot.gender
                      ? "Uploading…"
                      : slot.url
                        ? `Replace ${slot.gender === "male" ? "Male" : "Female"} Style`
                        : `Upload ${slot.gender === "male" ? "Male" : "Female"} Style`}
                  </span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => void handleCharacterUpload(slot.gender, e)}
                    disabled={uploadingChar !== null}
                    className="sr-only"
                  />
                </label>
              </div>
            ))}
          </div>

          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-on-surface-secondary">
              Master Animation Prompt Template
            </span>
            <textarea
              rows={4}
              value={aiPromptTemplate}
              onChange={(e) => setAiPromptTemplate(e.target.value)}
              className="rounded-xl bg-surface-input border border-outline-subtle p-3 text-xs leading-relaxed"
            />
            <span className="text-[11px] text-on-surface-muted">
              Available placeholders: <code>{"{{exerciseName}}"}</code>, <code>{"{{equipment}}"}</code>,{" "}
              <code>{"{{instructions}}"}</code>, <code>{"{{gender}}"}</code>
            </span>
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-on-surface-secondary">Aspect Ratio</span>
              <select
                value={aiAspectRatio}
                onChange={(e) => setAiAspectRatio(e.target.value as "16:9" | "9:16")}
                className="h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm"
              >
                <option value="16:9">16:9 (Landscape Studio)</option>
                <option value="9:16">9:16 (Vertical Mobile)</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-on-surface-secondary">Clip Duration</span>
              <select
                value={aiDurationSec}
                onChange={(e) => setAiDurationSec(Number(e.target.value))}
                className="h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm"
              >
                <option value={4}>4 seconds</option>
                <option value={6}>6 seconds</option>
                <option value={8}>8 seconds</option>
              </select>
            </label>
          </div>

          <button
            type="button"
            disabled={saveAiConfig.isPending}
            onClick={() =>
              saveAiConfig.mutate({
                promptTemplate: aiPromptTemplate,
                aspectRatio: aiAspectRatio,
                durationSeconds: aiDurationSec,
              })
            }
            className="h-11 rounded-full bg-primary hover:bg-primary-hover text-on-primary text-sm font-semibold cursor-pointer"
          >
            {saveAiConfig.isPending ? "Saving…" : "Save AI Character & Prompt Settings"}
          </button>
        </div>
      </ModalDialog>
    </div>
  );
}
