import { parseYouTubeInput } from "@trainengine/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import React, { useState } from "react";
import { Icon } from "../components/Icon";
import { apiFetch } from "../lib/api";

interface LibraryExercise {
  id: string;
  name: string;
  category: string;
  thumbnailUrl: string | null;
  defaultMetrics: string[];
}

interface DraftExercise {
  exerciseId: string;
  name: string;
  prescribedSets: number;
  repRangeLabel: string;
  rirTarget: string;
  coachCue: string;
  techniqueYoutubeUrl: string;
  trackingColumns: string[];
}

export function TrainerSchemasPage() {
  const qc = useQueryClient();
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [sectionTitle, setSectionTitle] = useState("Workout");
  const [draftExercises, setDraftExercises] = useState<DraftExercise[]>([]);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const { data: schemasData } = useQuery({
    queryKey: ["trainer-schemas"],
    queryFn: () =>
      apiFetch<{ schemas: Array<{ id: string; title: string; exercise_count: number; assigned_clients: number }> }>(
        "/api/trainer/schemas"
      ),
  });

  const { data: libData } = useQuery({
    queryKey: ["trainer-exercises"],
    queryFn: () => apiFetch<{ exercises: LibraryExercise[] }>("/api/trainer/exercises"),
  });

  const saveSchema = useMutation({
    mutationFn: () =>
      apiFetch("/api/trainer/schemas", {
        method: "POST",
        body: JSON.stringify({
          title,
          workoutNotes: notes || null,
          isTemplate: true,
          sections: [
            {
              title: sectionTitle || "Workout",
              sectionType: "regular",
              sortOrder: 0,
              exercises: draftExercises.map((e, idx) => ({
                exerciseId: e.exerciseId,
                sortOrder: idx,
                prescribedSets: e.prescribedSets,
                repRangeLabel: e.repRangeLabel || null,
                rirTarget: e.rirTarget || null,
                trackingColumns: e.trackingColumns,
                coachCue: e.coachCue || null,
                techniqueYoutubeUrl: e.techniqueYoutubeUrl || null,
              })),
            },
          ],
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["trainer-schemas"] });
      setTitle("");
      setNotes("");
      setDraftExercises([]);
      setSavedMsg("Workout schema saved! You can now assign it from any Client 360° workspace.");
    },
  });

  function addExercise(ex: LibraryExercise) {
    setDraftExercises((prev) => [
      ...prev,
      {
        exerciseId: ex.id,
        name: ex.name,
        prescribedSets: 3,
        repRangeLabel: "10-12 reps",
        rirTarget: "2",
        coachCue: "",
        techniqueYoutubeUrl: "",
        trackingColumns: ex.defaultMetrics.length ? ex.defaultMetrics : ["reps", "weight"],
      },
    ]);
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Workout Schema Builder</h1>
        <p className="text-sm text-on-surface-secondary">
          Compose reusable workout templates from the CloudFront Exercise Library and attach YouTube technique links.
        </p>
      </div>

      {savedMsg && (
        <div className="p-3.5 rounded-2xl bg-success-tint border border-success/30 text-success text-sm">
          {savedMsg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left 4 cols: Library Picker + Existing Schemas */}
        <div className="lg:col-span-4 flex flex-col gap-5">
          <section className="bg-surface-card border border-outline-subtle rounded-[20px] p-4 flex flex-col gap-3">
            <h2 className="text-base font-semibold">Exercise Library</h2>
            <div className="flex flex-col gap-2 max-h-80 overflow-y-auto">
              {(libData?.exercises ?? []).map((ex) => (
                <button
                  key={ex.id}
                  type="button"
                  onClick={() => addExercise(ex)}
                  className="bg-surface-card-elevated hover:bg-surface-card-header border border-outline-subtle rounded-xl p-2.5 flex items-center justify-between gap-2.5 text-left cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-surface-media-stage flex items-center justify-center shrink-0 overflow-hidden">
                      {ex.thumbnailUrl ? (
                        <img src={ex.thumbnailUrl} alt={ex.name} className="w-full h-full object-contain" />
                      ) : (
                        <Icon name="fitness_center" size={18} className="text-surface" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-medium truncate">{ex.name}</div>
                      <div className="text-[11px] text-on-surface-muted capitalize">{ex.category}</div>
                    </div>
                  </div>
                  <Icon name="add_circle" size={20} className="text-primary shrink-0" />
                </button>
              ))}
            </div>
          </section>

          <section className="bg-surface-card border border-outline-subtle rounded-[20px] p-4 flex flex-col gap-2.5">
            <h2 className="text-base font-semibold">Saved Schemas</h2>
            {(schemasData?.schemas ?? []).map((s) => (
              <div
                key={s.id}
                className="bg-surface-card-elevated border border-outline-subtle rounded-xl p-3 flex items-center justify-between text-sm"
              >
                <span className="font-medium truncate">{s.title}</span>
                <span className="text-xs text-on-surface-muted tabular-nums shrink-0">
                  {s.exercise_count} ex · {s.assigned_clients} clients
                </span>
              </div>
            ))}
          </section>
        </div>

        {/* Right 8 cols: Schema Composer */}
        <section className="lg:col-span-8 bg-surface-card border border-outline-subtle rounded-[20px] p-5 flex flex-col gap-4">
          <div className="grid sm:grid-cols-2 gap-3">
            <input
              required
              placeholder="Schema Title (e.g. At Home, PUSH)"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="h-11 rounded-xl bg-surface-input border border-outline-subtle px-3.5 text-sm font-semibold"
            />
            <input
              placeholder="Section Name (e.g. Warmup, Workout)"
              value={sectionTitle}
              onChange={(e) => setSectionTitle(e.target.value)}
              className="h-11 rounded-xl bg-surface-input border border-outline-subtle px-3.5 text-sm"
            />
          </div>
          <textarea
            rows={2}
            placeholder="Workout notes shown to client (e.g. RIR guidance)…"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="w-full rounded-xl bg-surface-input border border-outline-subtle p-3 text-sm"
          />

          <div className="flex flex-col gap-3">
            {draftExercises.map((ex, i) => {
              const ytValid = ex.techniqueYoutubeUrl ? parseYouTubeInput(ex.techniqueYoutubeUrl) : null;
              return (
                <div
                  key={`${ex.exerciseId}-${i}`}
                  className="bg-surface-card-elevated border border-outline-subtle rounded-2xl p-4 flex flex-col gap-2.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-sm">
                      {i + 1}. {ex.name}
                    </span>
                    <button
                      type="button"
                      onClick={() => setDraftExercises((p) => p.filter((_, idx) => idx !== i))}
                      className="text-destructive text-xs cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>
                  <div className="grid sm:grid-cols-3 gap-2">
                    <input
                      type="number"
                      min={1}
                      value={ex.prescribedSets}
                      onChange={(e) =>
                        setDraftExercises((p) =>
                          p.map((item, idx) => (idx === i ? { ...item, prescribedSets: Number(e.target.value) } : item))
                        )
                      }
                      placeholder="Sets"
                      className="h-9 rounded-lg bg-surface-input border border-outline-subtle px-3 text-xs tabular-nums"
                    />
                    <input
                      value={ex.repRangeLabel}
                      onChange={(e) =>
                        setDraftExercises((p) =>
                          p.map((item, idx) => (idx === i ? { ...item, repRangeLabel: e.target.value } : item))
                        )
                      }
                      placeholder="Rep range (e.g. 10-12 reps)"
                      className="h-9 rounded-lg bg-surface-input border border-outline-subtle px-3 text-xs"
                    />
                    <input
                      value={ex.rirTarget}
                      onChange={(e) =>
                        setDraftExercises((p) =>
                          p.map((item, idx) => (idx === i ? { ...item, rirTarget: e.target.value } : item))
                        )
                      }
                      placeholder="Target RIR"
                      className="h-9 rounded-lg bg-surface-input border border-outline-subtle px-3 text-xs"
                    />
                  </div>
                  <input
                    value={ex.coachCue}
                    onChange={(e) =>
                      setDraftExercises((p) =>
                        p.map((item, idx) => (idx === i ? { ...item, coachCue: e.target.value } : item))
                      )
                    }
                    placeholder="Coaching cue (e.g. Keep elbow locked in place)"
                    className="h-9 rounded-lg bg-surface-input border border-outline-subtle px-3 text-xs"
                  />
                  <div className="flex items-center gap-2">
                    <input
                      value={ex.techniqueYoutubeUrl}
                      onChange={(e) =>
                        setDraftExercises((p) =>
                          p.map((item, idx) => (idx === i ? { ...item, techniqueYoutubeUrl: e.target.value } : item))
                        )
                      }
                      placeholder="Optional YouTube technique link (watch, youtu.be, or Shorts)"
                      className="flex-1 h-9 rounded-lg bg-surface-input border border-outline-subtle px-3 text-xs"
                    />
                    {ytValid && (
                      <span className="px-2.5 py-1 rounded-full bg-success-tint text-success text-[11px] font-semibold">
                        YouTube Linked
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
            {draftExercises.length === 0 && (
              <div className="py-10 text-center text-sm text-on-surface-muted border border-dashed border-outline rounded-2xl">
                Click exercises from the library on the left to add them to this workout schema.
              </div>
            )}
          </div>

          <button
            type="button"
            disabled={!title.trim() || draftExercises.length === 0 || saveSchema.isPending}
            onClick={() => saveSchema.mutate()}
            className="h-12 rounded-full bg-primary hover:bg-primary-hover disabled:opacity-50 text-on-primary text-sm font-semibold cursor-pointer"
          >
            {saveSchema.isPending ? "Saving Schema…" : "Save Workout Schema"}
          </button>
        </section>
      </div>
    </div>
  );
}
