import { parseYouTubeInput } from "@trainengine/shared";
import { EXERCISE_CATEGORIES, matchesExerciseCategoryFilter, type ExerciseCategory } from "@trainengine/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import React, { useState } from "react";
import { Icon } from "../components/Icon";
import { ModalDialog } from "../components/ModalDialog";
import { YouTubeFacade } from "../components/YouTubeFacade";
import { apiFetch } from "../lib/api";
import {
  type TechniqueVideoInfo,
  uploadTrainerTechniqueVideo,
} from "../lib/uploadTechniqueVideo";

interface TrainerExercise {
  id: string;
  slug?: string;
  isGlobal: boolean;
  name: string;
  category: string;
  primaryMuscles: string[];
  secondaryMuscles?: string[];
  equipment?: string | null;
  thumbnailUrl: string | null;
  posterUrl?: string | null;
  demoVideoUrl: string | null;
  femaleThumbnailUrl?: string | null;
  femalePosterUrl?: string | null;
  femaleDemoVideoUrl?: string | null;
  submittedForGlobal?: boolean;
  instructions?: string | null;
  defaultCoachCue: string | null;
  defaultMetrics?: string[];
  techniqueVideoKey?: string | null;
  techniqueVideoUrl?: string | null;
  techniqueYoutubeId?: string | null;
  techniqueYoutubeStart?: number | null;
  techniqueVideo: TechniqueVideoInfo | null;
}

interface AutofillSuggestion {
  category: ExerciseCategory;
  equipment: string;
  primaryMuscles: string[];
  secondaryMuscles: string[];
  defaultMetrics: Array<"reps" | "weight" | "time" | "rir" | "distance">;
  instructions: string;
  defaultCoachCue: string;
}

const CATEGORIES = EXERCISE_CATEGORIES;
const FILTER_CATEGORIES = ["all", ...EXERCISE_CATEGORIES] as const;

export function TrainerExerciseLibraryPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [catFilter, setCatFilter] = useState<(typeof FILTER_CATEGORIES)[number]>("all");
  const [notice, setNotice] = useState<string | null>(null);

  // Preview How-To modal state
  const [previewEx, setPreviewEx] = useState<TrainerExercise | null>(null);
  const [previewMedia, setPreviewMedia] = useState<"animation" | "coach">("animation");
  const [previewGender, setPreviewGender] = useState<"male" | "female">("male");

  // Upload Technique Video (Direct 40 MB + YouTube) modal state
  const [editing, setEditing] = useState<TrainerExercise | null>(null);
  const [ytUrl, setYtUrl] = useState("");
  const [editVideoKey, setEditVideoKey] = useState<string | null>(null);
  const [editVideoPreviewUrl, setEditVideoPreviewUrl] = useState<string | null>(null);
  const [editUploadPct, setEditUploadPct] = useState<number | null>(null);
  const [editUploadErr, setEditUploadErr] = useState<string | null>(null);
  const [cue, setCue] = useState("");

  // Create Custom Exercise modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newCategory, setNewCategory] = useState<(typeof CATEGORIES)[number]>("strength");
  const [newEquipment, setNewEquipment] = useState("");
  const [newPrimaryMuscles, setNewPrimaryMuscles] = useState("");
  const [newSecondaryMuscles, setNewSecondaryMuscles] = useState("");
  const [newYt, setNewYt] = useState("");
  const [newVideoKey, setNewVideoKey] = useState<string | null>(null);
  const [newVideoPreviewUrl, setNewVideoPreviewUrl] = useState<string | null>(null);
  const [newUploadPct, setNewUploadPct] = useState<number | null>(null);
  const [newUploadErr, setNewUploadErr] = useState<string | null>(null);
  const [newInstr, setNewInstr] = useState("");
  const [submitForGlobal, setSubmitForGlobal] = useState(true);
  const [aiError, setAiError] = useState<string | null>(null);

  const { data } = useQuery({
    queryKey: ["trainer-exercises"],
    queryFn: () => apiFetch<{ exercises: TrainerExercise[] }>("/api/trainer/exercises"),
  });

  const saveOverride = useMutation({
    mutationFn: () =>
      apiFetch(`/api/trainer/exercises/${editing!.id}/override`, {
        method: "PUT",
        body: JSON.stringify({
          youtubeUrl: ytUrl.trim() || null,
          techniqueVideoKey: editVideoKey,
          defaultCoachCue: cue.trim() || null,
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["trainer-exercises"] });
      setEditing(null);
      setEditUploadPct(null);
      setEditUploadErr(null);
      setNotice("Saved technique video and coaching cue.");
    },
  });

  async function handleEditVideoSelect(file: File | null | undefined) {
    if (!file || !editing) return;
    setEditUploadErr(null);
    setEditUploadPct(1);
    try {
      const uploaded = await uploadTrainerTechniqueVideo({
        file,
        exerciseSlug: editing.slug || editing.name,
        onProgress: (pct) => setEditUploadPct(pct),
      });
      setEditVideoKey(uploaded.objectKey);
      setEditVideoPreviewUrl(uploaded.cdnUrl);
    } catch (err) {
      setEditUploadErr(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setEditUploadPct(null);
    }
  }

  async function handleNewVideoSelect(file: File | null | undefined) {
    if (!file) return;
    setNewUploadErr(null);
    setNewUploadPct(1);
    try {
      const uploaded = await uploadTrainerTechniqueVideo({
        file,
        exerciseSlug: newName.trim() || "custom-exercise",
        onProgress: (pct) => setNewUploadPct(pct),
      });
      setNewVideoKey(uploaded.objectKey);
      setNewVideoPreviewUrl(uploaded.cdnUrl);
    } catch (err) {
      setNewUploadErr(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setNewUploadPct(null);
    }
  }

  const aiAutofill = useMutation({
    mutationFn: () =>
      apiFetch<{ suggestion: AutofillSuggestion }>("/api/ai/exercise-autofill", {
        method: "POST",
        body: JSON.stringify({
          name: newName.trim(),
          equipment: newEquipment.trim() || null,
          category: newCategory,
        }),
      }),
    onSuccess: ({ suggestion }) => {
      setAiError(null);
      setNewCategory(suggestion.category);
      if (suggestion.equipment) setNewEquipment(suggestion.equipment);
      if (suggestion.primaryMuscles.length) setNewPrimaryMuscles(suggestion.primaryMuscles.join(", "));
      if (suggestion.secondaryMuscles.length) setNewSecondaryMuscles(suggestion.secondaryMuscles.join(", "));
      if (suggestion.instructions) setNewInstr(suggestion.instructions);
    },
    onError: (err) => {
      setAiError(err instanceof Error ? err.message : "Gemini auto-fill failed");
    },
  });

  const createCustom = useMutation({
    mutationFn: () =>
      apiFetch("/api/trainer/exercises", {
        method: "POST",
        body: JSON.stringify({
          name: newName.trim(),
          category: newCategory,
          equipment: newEquipment.trim() || null,
          primaryMuscles: newPrimaryMuscles
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
          secondaryMuscles: newSecondaryMuscles
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
          youtubeUrl: newYt.trim() || null,
          techniqueVideoKey: newVideoKey,
          instructions: newInstr.trim() || null,
          submitForGlobal,
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["trainer-exercises"] });
      setCreateOpen(false);
      setNewName("");
      setNewCategory("strength");
      setNewEquipment("");
      setNewPrimaryMuscles("");
      setNewSecondaryMuscles("");
      setNewYt("");
      setNewVideoKey(null);
      setNewVideoPreviewUrl(null);
      setNewUploadPct(null);
      setNewUploadErr(null);
      setNewInstr("");
      setAiError(null);
      setNotice(
        submitForGlobal
          ? "Custom exercise saved and shared to TrainEngine for review!"
          : "Custom exercise saved to your studio library."
      );
    },
  });

  const submitExistingGlobal = useMutation({
    mutationFn: (exerciseId: string) =>
      apiFetch(`/api/trainer/exercises/${exerciseId}/submit-global`, { method: "POST" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["trainer-exercises"] });
      setNotice("Exercise shared to TrainEngine for review.");
    },
  });

  const filtered = (data?.exercises ?? []).filter((e) => {
    if (!matchesExerciseCategoryFilter(e, catFilter)) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      e.name.toLowerCase().includes(q) ||
      e.category.toLowerCase().includes(q) ||
      (e.equipment ?? "").toLowerCase().includes(q) ||
      (e.primaryMuscles ?? []).some((m) => m.toLowerCase().includes(q))
    );
  });

  function openPreview(ex: TrainerExercise) {
    setPreviewEx(ex);
    setPreviewMedia(ex.demoVideoUrl || ex.femaleDemoVideoUrl ? "animation" : ex.techniqueVideo ? "coach" : "animation");
    setPreviewGender(ex.demoVideoUrl ? "male" : ex.femaleDemoVideoUrl ? "female" : "male");
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Exercise Library</h1>
          <p className="text-sm text-on-surface-secondary">
            Preview anatomical demo videos &amp; instructions, upload your own technique videos (up to 40 MB) or YouTube links, and contribute exercises to the global database.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setAiError(null);
            setCreateOpen(true);
          }}
          className="h-11 px-5 rounded-full bg-primary hover:bg-primary-hover text-on-primary text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
        >
          <Icon name="add" size={18} />
          <span>New Custom Exercise</span>
        </button>
      </div>

      {notice && (
        <div className="p-3.5 rounded-2xl bg-success-tint border border-success/30 text-success text-sm flex items-center justify-between gap-2">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="cursor-pointer">
            <Icon name="close" size={16} />
          </button>
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {FILTER_CATEGORIES.map((cat) => (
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
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by exercise, muscle, or equipment…"
          className="w-full sm:w-72 h-10 rounded-xl bg-surface-card border border-outline-subtle px-4 text-sm"
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {filtered.map((ex) => (
          <div
            key={ex.id}
            className="bg-surface-card border border-outline-subtle rounded-[20px] p-4 flex flex-col gap-3"
          >
            <button
              type="button"
              onClick={() => openPreview(ex)}
              className="flex items-center gap-3 text-left group cursor-pointer"
            >
              <div className="w-12 h-12 rounded-xl bg-surface-media-stage flex items-center justify-center overflow-hidden shrink-0">
                {ex.thumbnailUrl || ex.femaleThumbnailUrl ? (
                  <img
                    src={(ex.thumbnailUrl || ex.femaleThumbnailUrl)!}
                    alt={ex.name}
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <Icon name="fitness_center" size={22} className="text-surface" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="text-base font-semibold truncate group-hover:text-primary transition-colors">
                  {ex.name}
                </h2>
                <div className="text-xs text-on-surface-secondary capitalize truncate">
                  {ex.isGlobal ? "TrainEngine Demo" : "Custom"} · {ex.category}
                  {ex.equipment ? ` · ${ex.equipment}` : ""}
                </div>
              </div>
            </button>

            {ex.instructions && (
              <p className="text-xs text-on-surface-secondary line-clamp-2 leading-relaxed">
                {ex.instructions}
              </p>
            )}

            <div className="flex flex-wrap gap-1.5">
              {ex.demoVideoUrl && ex.femaleDemoVideoUrl ? (
                <span className="px-2.5 py-0.5 rounded-full bg-surface-card-elevated text-[11px] text-on-surface-secondary">
                  Male + Female Demo
                </span>
              ) : ex.demoVideoUrl || ex.femaleDemoVideoUrl ? (
                <span className="px-2.5 py-0.5 rounded-full bg-surface-card-elevated text-[11px] text-on-surface-secondary">
                  Demo Animation
                </span>
              ) : null}
              {ex.techniqueVideo && (
                <span className="px-2.5 py-0.5 rounded-full bg-primary-tint text-primary text-[11px] font-semibold inline-flex items-center gap-1">
                  <Icon
                    name={ex.techniqueVideo.source === "upload" ? "videocam" : "smart_display"}
                    size={13}
                  />
                  <span>
                    {ex.techniqueVideo.source === "upload" ? "Coach Video Uploaded" : "YouTube Linked"}
                  </span>
                </span>
              )}
              {!ex.isGlobal && ex.submittedForGlobal && (
                <span className="px-2.5 py-0.5 rounded-full bg-primary-tint/60 border border-primary-border text-primary text-[11px] font-semibold">
                  Shared to TrainEngine
                </span>
              )}
            </div>

            <div className="mt-auto flex flex-col gap-2 pt-1">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => openPreview(ex)}
                  className="flex-1 h-9 rounded-full bg-surface-card-elevated hover:bg-surface-card-header border border-outline-subtle text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Icon name="play_circle" size={16} className="text-primary" />
                  <span>Preview How-To</span>
                </button>
                {!ex.isGlobal && !ex.submittedForGlobal && (
                  <button
                    type="button"
                    onClick={() => submitExistingGlobal.mutate(ex.id)}
                    disabled={submitExistingGlobal.isPending}
                    title="Share to TrainEngine"
                    className="h-9 px-3 rounded-full bg-primary-tint border border-primary-border text-primary text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Icon name="public" size={15} />
                    <span>Share</span>
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  setEditing(ex);
                  const ytId = ex.techniqueYoutubeId ?? ex.techniqueVideo?.youtubeVideoId ?? null;
                  setYtUrl(ytId ? `https://youtu.be/${ytId}` : "");
                  setEditVideoKey(ex.techniqueVideoKey ?? ex.techniqueVideo?.videoKey ?? null);
                  setEditVideoPreviewUrl(ex.techniqueVideoUrl ?? ex.techniqueVideo?.videoUrl ?? null);
                  setEditUploadPct(null);
                  setEditUploadErr(null);
                  setCue(ex.defaultCoachCue ?? "");
                }}
                className="h-9 rounded-full bg-surface-card-elevated hover:bg-surface-card-header border border-outline-subtle text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Icon name="video_call" size={16} className="text-primary" />
                <span>{ex.techniqueVideo ? "Edit Technique Video" : "Upload Technique Video"}</span>
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Preview How-To Modal (Demo Animation + YouTube + Instructions + Muscles) */}
      <ModalDialog
        open={Boolean(previewEx)}
        onClose={() => setPreviewEx(null)}
        title={previewEx ? `${previewEx.name} — How To` : "Exercise Preview"}
        maxWidthClass="max-w-xl"
      >
        {previewEx && (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => setPreviewMedia("animation")}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border cursor-pointer ${
                    previewMedia === "animation"
                      ? "bg-primary-tint border-primary-border text-primary"
                      : "bg-surface-card-elevated border-outline-subtle text-on-surface-secondary"
                  }`}
                >
                  Anatomical Animation
                </button>
                {previewEx.techniqueVideo && (
                  <button
                    type="button"
                    onClick={() => setPreviewMedia("coach")}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border inline-flex items-center gap-1.5 cursor-pointer ${
                      previewMedia === "coach"
                        ? "bg-primary-tint border-primary-border text-primary"
                        : "bg-surface-card-elevated border-outline-subtle text-on-surface-secondary"
                    }`}
                  >
                    <Icon
                      name={previewEx.techniqueVideo.source === "upload" ? "videocam" : "smart_display"}
                      size={15}
                    />
                    <span>
                      {previewEx.techniqueVideo.source === "upload" ? "Coach Video" : "Coach Video (YT)"}
                    </span>
                  </button>
                )}
              </div>

              {previewMedia === "animation" && previewEx.demoVideoUrl && previewEx.femaleDemoVideoUrl && (
                <div className="inline-flex bg-surface-card-elevated p-0.5 rounded-full border border-outline-subtle">
                  {(["male", "female"] as const).map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => setPreviewGender(g)}
                      className={`px-2.5 h-7 rounded-full text-[11px] font-semibold capitalize cursor-pointer ${
                        previewGender === g ? "bg-primary text-on-primary" : "text-on-surface-secondary"
                      }`}
                    >
                      {g}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {previewMedia === "coach" && previewEx.techniqueVideo ? (
              previewEx.techniqueVideo.videoUrl ? (
                <div className="w-full aspect-[16/10] rounded-2xl bg-black overflow-hidden flex items-center justify-center border border-outline-subtle">
                  <video
                    key={previewEx.techniqueVideo.videoUrl}
                    src={previewEx.techniqueVideo.videoUrl}
                    controls
                    playsInline
                    preload="metadata"
                    className="w-full h-full object-contain"
                  />
                </div>
              ) : previewEx.techniqueVideo.youtubeVideoId &&
                previewEx.techniqueVideo.thumbnailUrl &&
                previewEx.techniqueVideo.embedUrl ? (
                <YouTubeFacade
                  youtubeVideoId={previewEx.techniqueVideo.youtubeVideoId}
                  thumbnailUrl={previewEx.techniqueVideo.thumbnailUrl}
                  embedUrl={previewEx.techniqueVideo.embedUrl}
                  title={previewEx.name}
                />
              ) : null
            ) : (
              <div className="w-full aspect-[16/10] rounded-2xl bg-surface-media-stage overflow-hidden flex items-center justify-center">
                {(() => {
                  const vid =
                    previewGender === "female"
                      ? (previewEx.femaleDemoVideoUrl ?? previewEx.demoVideoUrl)
                      : (previewEx.demoVideoUrl ?? previewEx.femaleDemoVideoUrl);
                  const poster =
                    previewGender === "female"
                      ? (previewEx.femalePosterUrl ?? previewEx.posterUrl)
                      : (previewEx.posterUrl ?? previewEx.femalePosterUrl);
                  if (vid) {
                    return (
                      <video
                        key={vid}
                        src={vid}
                        poster={poster ?? undefined}
                        autoPlay
                        loop
                        muted
                        playsInline
                        controls
                        className="w-full h-full object-contain"
                      />
                    );
                  }
                  return (
                    <div className="text-center text-surface p-6">
                      <Icon name="fitness_center" size={40} className="text-on-surface-muted mb-2" />
                      <p className="text-xs text-on-surface-muted">
                        No demo animation uploaded yet for this exercise.
                      </p>
                    </div>
                  );
                })()}
              </div>
            )}

            <div className="flex flex-wrap gap-1.5">
              <span className="px-2.5 py-1 rounded-full bg-surface-card-elevated border border-outline-subtle text-xs capitalize">
                {previewEx.category}
              </span>
              {previewEx.equipment && (
                <span className="px-2.5 py-1 rounded-full bg-surface-card-elevated border border-outline-subtle text-xs">
                  {previewEx.equipment}
                </span>
              )}
              {(previewEx.primaryMuscles ?? []).map((m) => (
                <span
                  key={m}
                  className="px-2.5 py-1 rounded-full bg-primary-tint border border-primary-border text-primary text-xs font-medium"
                >
                  {m}
                </span>
              ))}
              {(previewEx.secondaryMuscles ?? []).map((m) => (
                <span
                  key={m}
                  className="px-2.5 py-1 rounded-full bg-surface-card-elevated text-on-surface-secondary text-xs"
                >
                  {m}
                </span>
              ))}
            </div>

            {previewEx.defaultCoachCue && (
              <div className="bg-primary-tint/50 border border-primary-border rounded-2xl p-3.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-primary mb-1">
                  YOUR DEFAULT COACH CUE
                </div>
                <p className="text-sm text-on-surface leading-relaxed">{previewEx.defaultCoachCue}</p>
              </div>
            )}

            <div className="bg-surface-card-elevated border border-outline-subtle rounded-2xl p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-secondary mb-1.5">
                HOW TO PERFORM
              </div>
              <p className="text-sm text-on-surface-secondary leading-relaxed whitespace-pre-line">
                {previewEx.instructions || "No step-by-step instructions added yet."}
              </p>
            </div>
          </div>
        )}
      </ModalDialog>

      {/* Upload Technique Video (Direct Upload 40 MB + YouTube) Modal */}
      <ModalDialog
        open={Boolean(editing)}
        onClose={() => {
          if (editUploadPct === null) setEditing(null);
        }}
        title={editing ? `Technique Video · ${editing.name}` : "Upload Technique Video"}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveOverride.mutate();
          }}
          className="flex flex-col gap-4"
        >
          {/* Direct Upload (Max 40 MB) */}
          <div className="flex flex-col gap-2 rounded-2xl bg-surface-card-elevated border border-outline-subtle p-3.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-xs font-semibold text-on-surface">Upload Video Directly</div>
                <div className="text-[11px] text-on-surface-muted">
                  MP4, MOV, or WebM · Max 40 MB · Hosted on TrainEngine Demo Media
                </div>
              </div>
              <label className="h-8 px-3 rounded-full bg-primary-tint border border-primary-border text-primary text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:bg-primary hover:text-on-primary transition-colors shrink-0">
                <Icon name="upload" size={15} />
                <span>{editUploadPct !== null ? `${editUploadPct}%` : editVideoKey ? "Replace" : "Choose Video"}</span>
                <input
                  type="file"
                  accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm"
                  disabled={editUploadPct !== null}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    void handleEditVideoSelect(f);
                  }}
                  className="hidden"
                />
              </label>
            </div>

            {editUploadPct !== null && (
              <div className="flex flex-col gap-1">
                <div className="h-2 w-full rounded-full bg-surface-input overflow-hidden">
                  <div
                    className="h-full bg-primary transition-[width] duration-150"
                    style={{ width: `${editUploadPct}%` }}
                  />
                </div>
                <span className="text-[11px] text-primary font-semibold tabular-nums">
                  Uploading video… {editUploadPct}%
                </span>
              </div>
            )}

            {editUploadErr && (
              <p className="text-xs text-destructive">{editUploadErr}</p>
            )}

            {editVideoPreviewUrl && (
              <div className="flex flex-col gap-2 pt-1">
                <div className="w-full aspect-video rounded-xl bg-black overflow-hidden border border-outline-subtle">
                  <video
                    key={editVideoPreviewUrl}
                    src={editVideoPreviewUrl}
                    controls
                    playsInline
                    preload="metadata"
                    className="w-full h-full object-contain"
                  />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-success font-medium inline-flex items-center gap-1">
                    <Icon name="check_circle" size={14} />
                    <span>Uploaded video ready — click Save below</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setEditVideoKey(null);
                      setEditVideoPreviewUrl(null);
                    }}
                    className="text-xs text-destructive font-semibold hover:underline cursor-pointer"
                  >
                    Remove Video
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-xs text-on-surface-secondary">
              Or YouTube Link (watch, youtu.be, Unlisted, or Shorts)
            </label>
            <input
              value={ytUrl}
              onChange={(e) => setYtUrl(e.target.value)}
              placeholder="https://youtube.com/shorts/..."
              className="h-11 rounded-xl bg-surface-input border border-outline-subtle px-3.5 text-sm"
            />
            {ytUrl && !parseYouTubeInput(ytUrl) && (
              <span className="text-xs text-destructive">Enter a valid YouTube URL or leave blank to remove.</span>
            )}
            {editVideoKey && ytUrl && (
              <span className="text-[11px] text-on-surface-muted">
                Note: Your directly uploaded video takes priority over the YouTube link for clients.
              </span>
            )}
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-xs text-on-surface-secondary">Default Coaching Cue</label>
            <textarea
              rows={3}
              value={cue}
              onChange={(e) => setCue(e.target.value)}
              placeholder="Cue automatically shown to clients whenever you add this exercise…"
              className="rounded-xl bg-surface-input border border-outline-subtle p-3 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={
              editUploadPct !== null ||
              Boolean(ytUrl && !parseYouTubeInput(ytUrl)) ||
              saveOverride.isPending
            }
            className="h-11 rounded-full bg-primary disabled:opacity-50 text-on-primary text-sm font-semibold cursor-pointer"
          >
            {saveOverride.isPending ? "Saving…" : "Save Technique Video & Cue"}
          </button>
        </form>
      </ModalDialog>

      {/* Create Custom Exercise Modal (with Gemini AI Auto-Fill + Global DB Contribution) */}
      <ModalDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Custom Exercise"
        maxWidthClass="max-w-lg"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createCustom.mutate();
          }}
          className="flex flex-col gap-3.5"
        >
          <div className="flex flex-col gap-1">
            <label className="text-xs text-on-surface-secondary font-medium">Exercise Name</label>
            <div className="flex gap-2">
              <input
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g. Tempo Bulgarian Split Squat"
                className="flex-1 h-11 rounded-xl bg-surface-input border border-outline-subtle px-3.5 text-sm"
              />
              <button
                type="button"
                disabled={newName.trim().length < 2 || aiAutofill.isPending}
                onClick={() => aiAutofill.mutate()}
                className="h-11 px-3.5 rounded-xl bg-primary-tint border border-primary-border text-primary text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-45 hover:bg-primary hover:text-on-primary transition-colors"
              >
                <Icon name="auto_awesome" size={16} />
                <span>{aiAutofill.isPending ? "Filling…" : "AI Auto-Fill"}</span>
              </button>
            </div>
            {aiError && <span className="text-xs text-destructive mt-0.5">{aiError}</span>}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <label className="flex flex-col gap-1">
              <span className="text-xs text-on-surface-secondary font-medium">Category</span>
              <select
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value as (typeof CATEGORIES)[number])}
                className="h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm capitalize"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs text-on-surface-secondary font-medium">Equipment</span>
              <input
                value={newEquipment}
                onChange={(e) => setNewEquipment(e.target.value)}
                placeholder="e.g. Dumbbells, Bench"
                className="h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <label className="flex flex-col gap-1">
              <span className="text-xs text-on-surface-secondary font-medium">Primary Muscles</span>
              <input
                value={newPrimaryMuscles}
                onChange={(e) => setNewPrimaryMuscles(e.target.value)}
                placeholder="Quads, Glutes"
                className="h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs text-on-surface-secondary font-medium">Secondary Muscles</span>
              <input
                value={newSecondaryMuscles}
                onChange={(e) => setNewSecondaryMuscles(e.target.value)}
                placeholder="Core, Hamstrings"
                className="h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm"
              />
            </label>
          </div>

          {/* Direct Technique Video Upload (Max 40 MB) */}
          <div className="flex flex-col gap-2 rounded-xl bg-surface-card-elevated border border-outline-subtle p-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-xs font-semibold text-on-surface">Upload Technique Video (optional)</div>
                <div className="text-[11px] text-on-surface-muted">MP4, MOV, or WebM · Max 40 MB</div>
              </div>
              <label className="h-8 px-3 rounded-full bg-primary-tint border border-primary-border text-primary text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:bg-primary hover:text-on-primary transition-colors shrink-0">
                <Icon name="upload" size={15} />
                <span>{newUploadPct !== null ? `${newUploadPct}%` : newVideoKey ? "Replace" : "Upload Video"}</span>
                <input
                  type="file"
                  accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm"
                  disabled={newUploadPct !== null}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    void handleNewVideoSelect(f);
                  }}
                  className="hidden"
                />
              </label>
            </div>
            {newUploadPct !== null && (
              <div className="h-1.5 w-full rounded-full bg-surface-input overflow-hidden">
                <div
                  className="h-full bg-primary transition-[width] duration-150"
                  style={{ width: `${newUploadPct}%` }}
                />
              </div>
            )}
            {newUploadErr && <span className="text-xs text-destructive">{newUploadErr}</span>}
            {newVideoPreviewUrl && (
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-success font-medium inline-flex items-center gap-1">
                  <Icon name="check_circle" size={14} />
                  <span>Technique video attached</span>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setNewVideoKey(null);
                    setNewVideoPreviewUrl(null);
                  }}
                  className="text-destructive font-semibold hover:underline cursor-pointer"
                >
                  Remove
                </button>
              </div>
            )}
          </div>

          <label className="flex flex-col gap-1">
            <span className="text-xs text-on-surface-secondary font-medium">Or YouTube Technique Link (optional)</span>
            <input
              value={newYt}
              onChange={(e) => setNewYt(e.target.value)}
              placeholder="https://youtube.com/watch?v=... or Shorts"
              className="h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-xs text-on-surface-secondary font-medium">Step-by-Step Instructions</span>
            <textarea
              rows={4}
              value={newInstr}
              onChange={(e) => setNewInstr(e.target.value)}
              placeholder="1. Setup…&#10;2. Movement…&#10;3. Return…"
              className="rounded-xl bg-surface-input border border-outline-subtle p-3 text-sm"
            />
          </label>

          <label className="flex items-start gap-2.5 rounded-xl bg-surface-card-elevated border border-outline-subtle p-3 cursor-pointer">
            <input
              type="checkbox"
              checked={submitForGlobal}
              onChange={(e) => setSubmitForGlobal(e.target.checked)}
              className="mt-0.5 accent-primary"
            />
            <div className="text-xs">
              <div className="font-semibold text-on-surface">Share to TrainEngine</div>
              <div className="text-on-surface-secondary">
                Share this exercise for platform review so TrainEngine can add anatomical animations and make it available in the main catalog.
              </div>
            </div>
          </label>

          <button
            type="submit"
            disabled={createCustom.isPending || newUploadPct !== null}
            className="h-11 rounded-full bg-primary hover:bg-primary-hover disabled:opacity-50 text-on-primary text-sm font-semibold cursor-pointer"
          >
            {createCustom.isPending ? "Saving…" : newUploadPct !== null ? `Uploading Video (${newUploadPct}%)…` : "Save Custom Exercise"}
          </button>
        </form>
      </ModalDialog>
    </div>
  );
}
