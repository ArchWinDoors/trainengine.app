import { parseYouTubeInput } from "@trainengine/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import React, { useState } from "react";
import { Icon } from "../components/Icon";
import { ModalDialog } from "../components/ModalDialog";
import { apiFetch } from "../lib/api";

interface TrainerExercise {
  id: string;
  isGlobal: boolean;
  name: string;
  category: string;
  primaryMuscles: string[];
  thumbnailUrl: string | null;
  demoVideoUrl: string | null;
  defaultCoachCue: string | null;
  techniqueVideo: {
    youtubeVideoId: string;
    thumbnailUrl: string;
    embedUrl: string;
  } | null;
}

export function TrainerExerciseLibraryPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<TrainerExercise | null>(null);
  const [ytUrl, setYtUrl] = useState("");
  const [cue, setCue] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newYt, setNewYt] = useState("");
  const [newInstr, setNewInstr] = useState("");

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
          defaultCoachCue: cue.trim() || null,
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["trainer-exercises"] });
      setEditing(null);
    },
  });

  const createCustom = useMutation({
    mutationFn: () =>
      apiFetch("/api/trainer/exercises", {
        method: "POST",
        body: JSON.stringify({
          name: newName,
          youtubeUrl: newYt.trim() || null,
          instructions: newInstr.trim() || null,
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["trainer-exercises"] });
      setCreateOpen(false);
      setNewName("");
      setNewYt("");
      setNewInstr("");
    },
  });

  const filtered = (data?.exercises ?? []).filter((e) =>
    e.name.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Exercise Library</h1>
          <p className="text-sm text-on-surface-secondary">
            CloudFront anatomical animations plus your own YouTube technique videos &amp; default coaching cues.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="h-11 px-5 rounded-full bg-primary hover:bg-primary-hover text-on-primary text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
        >
          <Icon name="add" size={18} />
          <span>New Custom Exercise</span>
        </button>
      </div>

      <input
        type="search"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search exercises…"
        className="w-full max-w-md h-11 rounded-xl bg-surface-card border border-outline-subtle px-4 text-sm"
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {filtered.map((ex) => (
          <div
            key={ex.id}
            className="bg-surface-card border border-outline-subtle rounded-[20px] p-4 flex flex-col gap-3"
          >
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-xl bg-surface-media-stage flex items-center justify-center overflow-hidden shrink-0">
                {ex.thumbnailUrl ? (
                  <img src={ex.thumbnailUrl} alt={ex.name} className="w-full h-full object-contain" />
                ) : (
                  <Icon name="fitness_center" size={22} className="text-surface" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="text-base font-semibold truncate">{ex.name}</h2>
                <div className="text-xs text-on-surface-secondary capitalize">
                  {ex.isGlobal ? "TrainEngine CDN" : "Custom"} · {ex.category}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {ex.demoVideoUrl && (
                <span className="px-2.5 py-0.5 rounded-full bg-surface-card-elevated text-[11px] text-on-surface-secondary">
                  CDN Animation
                </span>
              )}
              {ex.techniqueVideo && (
                <span className="px-2.5 py-0.5 rounded-full bg-primary-tint text-primary text-[11px] font-semibold inline-flex items-center gap-1">
                  <Icon name="smart_display" size={13} />
                  <span>YouTube Linked</span>
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                setEditing(ex);
                setYtUrl(
                  ex.techniqueVideo
                    ? `https://youtu.be/${ex.techniqueVideo.youtubeVideoId}`
                    : ""
                );
                setCue(ex.defaultCoachCue ?? "");
              }}
              className="mt-auto h-9 rounded-full bg-surface-card-elevated hover:bg-surface-card-header border border-outline-subtle text-xs font-semibold cursor-pointer"
            >
              {ex.techniqueVideo ? "Edit YouTube Video & Cue" : "+ Attach YouTube Technique Video"}
            </button>
          </div>
        ))}
      </div>

      <ModalDialog
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing ? `Coach Technique Video · ${editing.name}` : "Attach Technique Video"}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveOverride.mutate();
          }}
          className="flex flex-col gap-4"
        >
          <div className="flex flex-col gap-1.5">
            <label className="text-xs text-on-surface-secondary">
              YouTube Link (watch, youtu.be, Unlisted, or Shorts)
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
            disabled={Boolean(ytUrl && !parseYouTubeInput(ytUrl)) || saveOverride.isPending}
            className="h-11 rounded-full bg-primary disabled:opacity-50 text-on-primary text-sm font-semibold cursor-pointer"
          >
            Save Coach Video &amp; Cue
          </button>
        </form>
      </ModalDialog>

      <ModalDialog open={createOpen} onClose={() => setCreateOpen(false)} title="Create Custom Exercise">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createCustom.mutate();
          }}
          className="flex flex-col gap-3.5"
        >
          <input
            required
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Exercise Name (e.g. Tempo Bulgarian Split Squat)"
            className="h-11 rounded-xl bg-surface-input border border-outline-subtle px-3.5 text-sm"
          />
          <input
            value={newYt}
            onChange={(e) => setNewYt(e.target.value)}
            placeholder="YouTube Technique Link (optional)"
            className="h-11 rounded-xl bg-surface-input border border-outline-subtle px-3.5 text-sm"
          />
          <textarea
            rows={3}
            value={newInstr}
            onChange={(e) => setNewInstr(e.target.value)}
            placeholder="Step-by-step instructions…"
            className="rounded-xl bg-surface-input border border-outline-subtle p-3 text-sm"
          />
          <button
            type="submit"
            disabled={createCustom.isPending}
            className="h-11 rounded-full bg-primary text-on-primary text-sm font-semibold cursor-pointer"
          >
            Save Custom Exercise
          </button>
        </form>
      </ModalDialog>
    </div>
  );
}
