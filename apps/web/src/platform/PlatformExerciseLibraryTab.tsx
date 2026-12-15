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
  youtube_video_id: string | null;
  youtube_start_sec: number | null;
  instructions: string | null;
  default_metrics: Array<"reps" | "weight" | "time" | "rir" | "distance">;
  is_published: boolean;
  thumbnailUrl: string | null;
  demoVideoUrl: string | null;
  youtubeThumbUrl: string | null;
}

const CATEGORIES = ["all", "strength", "mobility", "cardio", "rehab", "core"] as const;
const METRIC_OPTIONS = ["reps", "weight", "time", "rir", "distance"] as const;

interface PlatformExerciseLibraryTabProps {
  onNotice: (msg: string) => void;
}

export function PlatformExerciseLibraryTab({ onNotice }: PlatformExerciseLibraryTabProps) {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [catFilter, setCatFilter] = useState<(typeof CATEGORIES)[number]>("all");

  // Modal state (null = closed, "new" = create, exercise object = edit)
  const [modalMode, setModalMode] = useState<"closed" | "new" | "edit">("closed");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [category, setCategory] = useState<GlobalExerciseRow["category"]>("strength");
  const [equipment, setEquipment] = useState("");
  const [primaryMuscles, setPrimaryMuscles] = useState("");
  const [secondaryMuscles, setSecondaryMuscles] = useState("");
  const [defaultMetrics, setDefaultMetrics] = useState<string[]>(["reps", "weight"]);
  const [thumbnailKey, setThumbnailKey] = useState("");
  const [posterKey, setPosterKey] = useState("");
  const [demoVideoKey, setDemoVideoKey] = useState("");
  const [demoVideoWebmKey, setDemoVideoWebmKey] = useState("");
  const [youtubeUrl, setYoutubeUrl] = useState("");
  const [instructions, setInstructions] = useState("");
  const [isPublished, setIsPublished] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);
  const [uploadingSlot, setUploadingSlot] = useState<"video" | "thumb" | "poster" | null>(null);
  const [previewVideoUrl, setPreviewVideoUrl] = useState<string | null>(null);
  const [previewThumbUrl, setPreviewThumbUrl] = useState<string | null>(null);
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);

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
    setYoutubeUrl("");
    setInstructions("");
    setIsPublished(true);
    setFormError(null);
    setPreviewVideoUrl(null);
    setPreviewThumbUrl(null);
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
    setYoutubeUrl(
      ex.youtube_video_id
        ? `https://youtu.be/${ex.youtube_video_id}${ex.youtube_start_sec ? `?t=${ex.youtube_start_sec}` : ""}`
        : ""
    );
    setInstructions(ex.instructions ?? "");
    setIsPublished(ex.is_published);
    setFormError(null);
    setPreviewVideoUrl(ex.demoVideoUrl ?? null);
    setPreviewThumbUrl(ex.thumbnailUrl ?? null);
    setUploadStatus(null);
    setModalMode("edit");
  };

  async function handleS3Upload(slot: "video" | "thumb" | "poster", e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setFormError(null);
    setUploadStatus(null);

    const effectiveSlug = (slug.trim() || name.trim())
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 64);
    if (effectiveSlug.length < 2) {
      setFormError("Enter an Exercise Name (at least 2 characters) before uploading media.");
      e.target.value = "";
      return;
    }

    const mime = file.type.toLowerCase();
    let assetType: string | null = null;
    if (slot === "video") {
      if (mime === "video/mp4" || file.name.toLowerCase().endsWith(".mp4")) assetType = "demo_mp4";
      else if (mime === "video/webm" || file.name.toLowerCase().endsWith(".webm")) assetType = "demo_webm";
      else if (mime === "image/gif" || file.name.toLowerCase().endsWith(".gif")) assetType = "demo_gif";
    } else if (slot === "thumb") {
      if (mime === "image/webp" || file.name.toLowerCase().endsWith(".webp")) assetType = "thumb_webp";
      else if (mime === "image/png" || file.name.toLowerCase().endsWith(".png")) assetType = "thumb_png";
      else if (mime === "image/jpeg" || /\.(jpe?g)$/i.test(file.name)) assetType = "thumb_jpg";
    } else if (slot === "poster") {
      if (mime === "image/webp" || file.name.toLowerCase().endsWith(".webp")) assetType = "poster_webp";
      else if (mime === "image/png" || file.name.toLowerCase().endsWith(".png")) assetType = "poster_png";
      else if (mime === "image/jpeg" || /\.(jpe?g)$/i.test(file.name)) assetType = "poster_jpg";
    }

    if (!assetType) {
      setFormError(
        slot === "video"
          ? "Unsupported video format. Upload an MP4, WebM, or GIF."
          : "Unsupported image format. Upload a WebP, PNG, or JPG."
      );
      e.target.value = "";
      return;
    }

    setUploadingSlot(slot);
    try {
      const version = `v${Math.floor(Date.now() / 1000)}`;
      const presigned = await apiFetch<{
        uploadUrl: string;
        objectKey: string;
        cdnUrl: string;
      }>("/api/platform/library/exercises/upload-url", {
        method: "POST",
        body: JSON.stringify({
          exerciseSlug: effectiveSlug,
          version,
          assetType,
        }),
      });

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

      const putRes = await fetch(presigned.uploadUrl, {
        method: "PUT",
        headers: {
          "Content-Type": contentType,
          "Cache-Control": "public, max-age=31536000, immutable",
        },
        body: file,
      });
      if (!putRes.ok) {
        throw new Error(`S3 upload failed (HTTP ${putRes.status}). Check your S3 CORS policy & IAM PutObject permission.`);
      }

      if (assetType === "demo_webm") {
        setDemoVideoWebmKey(presigned.objectKey);
        if (!demoVideoKey) setPreviewVideoUrl(presigned.cdnUrl);
      } else if (slot === "video") {
        setDemoVideoKey(presigned.objectKey);
        setPreviewVideoUrl(presigned.cdnUrl);
      } else if (slot === "thumb") {
        setThumbnailKey(presigned.objectKey);
        setPreviewThumbUrl(presigned.cdnUrl);
      } else {
        setPosterKey(presigned.objectKey);
      }

      setUploadStatus(`Uploaded to S3 & live on CDN: ${presigned.objectKey} (click Save Exercise to persist).`);
    } catch (err) {
      setFormError((err as Error).message);
    } finally {
      setUploadingSlot(null);
      e.target.value = "";
    }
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

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold tracking-tight">Global Exercise Library</h2>
          <p className="text-sm text-on-surface-secondary">
            Shared exercises, CDN animation keys, and default YouTube technique demos available to every trainer.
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
                  <Icon name="animation" size={13} />
                  <span>{ex.demo_video_key ? "CDN Animation" : "No CDN Anim"}</span>
                </span>
                <span
                  className={`px-2.5 py-0.5 rounded-full font-medium inline-flex items-center gap-1 ${
                    ex.youtube_video_id
                      ? "bg-info/15 text-info"
                      : "bg-surface-card-elevated text-on-surface-muted"
                  }`}
                >
                  <Icon name="smart_display" size={13} />
                  <span>{ex.youtube_video_id ? "YouTube Demo" : "No YouTube"}</span>
                </span>
                <span className="ml-auto font-mono text-[10px] text-on-surface-muted">
                  {ex.default_metrics.join(" / ")}
                </span>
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

          <div className="border-t border-outline-subtle pt-3 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-on-surface-muted">
                Media: AWS S3 / CloudFront CDN &amp; YouTube
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="h-8 px-3.5 rounded-full bg-primary hover:bg-primary-hover text-on-primary text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer">
                  <Icon name="video_call" size={16} />
                  <span>{uploadingSlot === "video" ? "Uploading Video…" : "Upload MP4 / WebM"}</span>
                  <input
                    type="file"
                    accept="video/mp4,video/webm,image/gif"
                    onChange={(e) => void handleS3Upload("video", e)}
                    disabled={uploadingSlot !== null}
                    className="sr-only"
                  />
                </label>
                <label className="h-8 px-3.5 rounded-full bg-surface-card-elevated hover:bg-surface-card-header border border-outline text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer">
                  <Icon name="image" size={15} />
                  <span>{uploadingSlot === "thumb" ? "Uploading…" : "Upload Thumbnail"}</span>
                  <input
                    type="file"
                    accept="image/webp,image/png,image/jpeg"
                    onChange={(e) => void handleS3Upload("thumb", e)}
                    disabled={uploadingSlot !== null}
                    className="sr-only"
                  />
                </label>
                <label className="h-8 px-3 rounded-full bg-surface-card-elevated hover:bg-surface-card-header border border-outline text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer">
                  <Icon name="photo" size={15} />
                  <span>{uploadingSlot === "poster" ? "Uploading…" : "Poster"}</span>
                  <input
                    type="file"
                    accept="image/webp,image/png,image/jpeg"
                    onChange={(e) => void handleS3Upload("poster", e)}
                    disabled={uploadingSlot !== null}
                    className="sr-only"
                  />
                </label>
              </div>
            </div>

            {uploadStatus && (
              <div className="p-2.5 rounded-xl bg-success-tint border border-success/30 text-success text-xs">
                {uploadStatus}
              </div>
            )}

            {(previewVideoUrl || previewThumbUrl) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-2xl bg-surface-card-elevated border border-outline-subtle">
                {previewVideoUrl && (
                  <div className="flex flex-col gap-1">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-on-surface-muted">
                      CloudFront Video Preview
                    </span>
                    <div className="rounded-xl overflow-hidden bg-surface-media-stage aspect-video flex items-center justify-center">
                      {previewVideoUrl.endsWith(".gif") ? (
                        <img src={previewVideoUrl} alt={name} className="w-full h-full object-contain" />
                      ) : (
                        <video
                          key={previewVideoUrl}
                          src={previewVideoUrl}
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
                {previewThumbUrl && (
                  <div className="flex flex-col gap-1">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-on-surface-muted">
                      Thumbnail Preview
                    </span>
                    <div className="rounded-xl overflow-hidden bg-surface-media-stage aspect-video flex items-center justify-center p-2">
                      <img src={previewThumbUrl} alt={name} className="max-h-full max-w-full object-contain" />
                    </div>
                  </div>
                )}
              </div>
            )}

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

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="flex flex-col gap-1">
                <span className="text-xs font-medium text-on-surface-secondary">
                  CDN Animation MP4 Key
                </span>
                <input
                  placeholder="exercises/back-squat/v1/demo.mp4"
                  value={demoVideoKey}
                  onChange={(e) => setDemoVideoKey(e.target.value)}
                  className="h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 font-mono text-xs"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs font-medium text-on-surface-secondary">
                  CDN Thumbnail Key
                </span>
                <input
                  placeholder="exercises/back-squat/v1/thumb.webp"
                  value={thumbnailKey}
                  onChange={(e) => setThumbnailKey(e.target.value)}
                  className="h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 font-mono text-xs"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="flex flex-col gap-1">
                <span className="text-xs font-medium text-on-surface-secondary">CDN Poster Key (optional)</span>
                <input
                  placeholder="exercises/back-squat/v1/poster.webp"
                  value={posterKey}
                  onChange={(e) => setPosterKey(e.target.value)}
                  className="h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 font-mono text-xs"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs font-medium text-on-surface-secondary">CDN WebM Key (optional)</span>
                <input
                  placeholder="exercises/back-squat/v1/demo.webm"
                  value={demoVideoWebmKey}
                  onChange={(e) => setDemoVideoWebmKey(e.target.value)}
                  className="h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 font-mono text-xs"
                />
              </label>
            </div>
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
