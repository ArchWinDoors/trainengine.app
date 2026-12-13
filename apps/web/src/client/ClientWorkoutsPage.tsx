import { useMutation, useQuery } from "@tanstack/react-query";
import React, { useEffect, useState } from "react";
import { Icon } from "../components/Icon";
import { ModalDialog } from "../components/ModalDialog";
import { apiFetch } from "../lib/api";
import { ExerciseDetailModal } from "./ExerciseDetailModal";

interface AssignedWorkout {
  assignment_id: string;
  schema_id: string;
  title: string;
  workout_notes: string | null;
  exercise_count: number;
}

interface RoutineExercise {
  id: string;
  exerciseId: string;
  name: string;
  prescribedSets: number;
  repRangeLabel: string | null;
  timeTargetLabel: string | null;
  rirTarget: string | null;
  restSeconds: number | null;
  trackingColumns: string[];
  coachCue: string | null;
  thumbnailUrl: string | null;
  techniqueVideo: {
    youtubeVideoId: string;
    startSec: number | null;
    thumbnailUrl: string;
    embedUrl: string;
  } | null;
}

interface RoutineDetail {
  id: string;
  title: string;
  workout_notes: string | null;
  sections: Array<{
    id: string;
    title: string;
    section_type: string;
    section_notes: string | null;
    exercises: RoutineExercise[];
  }>;
}

interface SetRowState {
  setNumber: number;
  reps: string;
  weightKg: string;
  timeSeconds: string;
  rir: string;
  isCompleted: boolean;
}

export function ClientWorkoutsPage() {
  const [selectedSchemaId, setSelectedSchemaId] = useState<string | null>(null);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [restSec, setRestSec] = useState<number | null>(null);
  const [restPaused, setRestPaused] = useState(false);
  const [setsByEx, setSetsByEx] = useState<Record<string, SetRowState[]>>({});
  const [inspectEx, setInspectEx] = useState<{
    id: string;
    yt: RoutineExercise["techniqueVideo"];
  } | null>(null);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [finishedBanner, setFinishedBanner] = useState<string | null>(null);

  const { data: listData } = useQuery({
    queryKey: ["client-workouts"],
    queryFn: () => apiFetch<{ workouts: AssignedWorkout[] }>("/api/client/workouts"),
  });

  const { data: detailData } = useQuery({
    queryKey: ["client-routine", selectedSchemaId],
    queryFn: () => apiFetch<{ routine: RoutineDetail }>(`/api/client/workouts/${selectedSchemaId}`),
    enabled: Boolean(selectedSchemaId),
  });

  // Live workout elapsed timer
  useEffect(() => {
    if (!activeSessionId) return;
    const t = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [activeSessionId]);

  // Live floating rest timer countdown
  useEffect(() => {
    if (restSec === null || restPaused) return;
    if (restSec <= 0) {
      setRestSec(null);
      return;
    }
    const t = setInterval(() => setRestSec((s) => (s && s > 0 ? s - 1 : null)), 1000);
    return () => clearInterval(t);
  }, [restSec, restPaused]);

  const startSession = useMutation({
    mutationFn: async (routine: RoutineDetail) => {
      const res = await apiFetch<{ session: { id: string } }>("/api/client/workouts/sessions", {
        method: "POST",
        body: JSON.stringify({ schemaId: routine.id, routineTitle: routine.title }),
      });
      return { sessionId: res.session.id, routine };
    },
    onSuccess: ({ sessionId, routine }) => {
      const initial: Record<string, SetRowState[]> = {};
      for (const sec of routine.sections) {
        for (const ex of sec.exercises) {
          initial[ex.exerciseId] = Array.from({ length: ex.prescribedSets }, (_, i) => ({
            setNumber: i + 1,
            reps: "10",
            weightKg: "0",
            timeSeconds: "30",
            rir: "2",
            isCompleted: false,
          }));
        }
      }
      setSetsByEx(initial);
      setElapsedSec(0);
      setActiveSessionId(sessionId);
    },
  });

  async function toggleSet(ex: RoutineExercise, row: SetRowState) {
    if (!activeSessionId) return;
    const nextCompleted = !row.isCompleted;
    setSetsByEx((prev) => ({
      ...prev,
      [ex.exerciseId]: (prev[ex.exerciseId] ?? []).map((r) =>
        r.setNumber === row.setNumber ? { ...r, isCompleted: nextCompleted } : r
      ),
    }));

    if (nextCompleted && (ex.restSeconds ?? 60) > 0) {
      setRestSec(ex.restSeconds ?? 60);
      setRestPaused(false);
    }

    await apiFetch(`/api/client/workouts/sessions/${activeSessionId}/sets`, {
      method: "PUT",
      body: JSON.stringify({
        exerciseId: ex.exerciseId,
        setNumber: row.setNumber,
        reps: row.reps ? Number(row.reps) : null,
        weightKg: row.weightKg ? Number(row.weightKg) : null,
        timeSeconds: row.timeSeconds ? Number(row.timeSeconds) : null,
        rir: row.rir ? Number(row.rir) : null,
        isCompleted: nextCompleted,
      }),
    });
  }

  function updateCell(exerciseId: string, setNumber: number, field: keyof SetRowState, val: string) {
    setSetsByEx((prev) => ({
      ...prev,
      [exerciseId]: (prev[exerciseId] ?? []).map((r) =>
        r.setNumber === setNumber ? { ...r, [field]: val } : r
      ),
    }));
  }

  function addSet(exerciseId: string) {
    setSetsByEx((prev) => {
      const list = prev[exerciseId] ?? [];
      const last = list[list.length - 1];
      return {
        ...prev,
        [exerciseId]: [
          ...list,
          {
            setNumber: list.length + 1,
            reps: last?.reps ?? "10",
            weightKg: last?.weightKg ?? "0",
            timeSeconds: last?.timeSeconds ?? "30",
            rir: last?.rir ?? "2",
            isCompleted: false,
          },
        ],
      };
    });
  }

  async function finishWorkout(discard = false) {
    if (!activeSessionId) return;
    await apiFetch(`/api/client/workouts/sessions/${activeSessionId}/finish`, {
      method: "POST",
      body: JSON.stringify({ durationSeconds: elapsedSec, discard }),
    });
    setActiveSessionId(null);
    setRestSec(null);
    setDiscardOpen(false);
    setSelectedSchemaId(null);
    setFinishedBanner(discard ? "Workout discarded." : "Workout saved! Your coach can now view your progress.");
  }

  const fmtTime = (s: number) =>
    `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

  const routine = detailData?.routine;

  return (
    <div className="w-full max-w-2xl mx-auto px-4 pt-5 flex flex-col gap-4">
      {finishedBanner && (
        <div className="px-4 py-3 rounded-2xl bg-success-tint border border-success/30 text-success text-sm flex items-center justify-between">
          <span>{finishedBanner}</span>
          <button type="button" onClick={() => setFinishedBanner(null)}>
            <Icon name="close" size={18} />
          </button>
        </div>
      )}

      {/* Active Workout Set Logger View */}
      {activeSessionId && routine ? (
        <div className="flex flex-col gap-4 pb-20">
          {/* Sticky Glass Top Bar */}
          <div className="sticky top-2 z-20 flex items-center justify-between gap-2">
            <div className="h-10 px-3.5 rounded-full bg-surface-pill-glass/85 backdrop-blur-lg border border-outline flex items-center gap-2 font-mono text-sm tabular-nums">
              <Icon name="timer" size={16} className="text-primary" />
              <span>{fmtTime(elapsedSec)}</span>
            </div>
            <h1 className="text-base font-semibold truncate">{routine.title}</h1>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setRestSec(60);
                  setRestPaused(false);
                }}
                aria-label="Start 60s rest timer"
                className="w-10 h-10 rounded-full bg-surface-pill-glass/85 backdrop-blur-lg border border-outline flex items-center justify-center text-on-surface"
              >
                <Icon name="av_timer" size={20} />
              </button>
              <button
                type="button"
                onClick={() => setDiscardOpen(true)}
                aria-label="Discard workout"
                className="w-10 h-10 rounded-full bg-surface-pill-glass/85 backdrop-blur-lg border border-outline flex items-center justify-center text-destructive"
              >
                <Icon name="delete_outline" size={20} />
              </button>
            </div>
          </div>

          {routine.workout_notes && (
            <div className="bg-surface-card border border-outline-subtle rounded-[20px] p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-secondary mb-1">
                WORKOUT NOTES
              </div>
              <p className="text-sm text-on-surface-secondary leading-relaxed">{routine.workout_notes}</p>
            </div>
          )}

          {routine.sections.map((sec) => (
            <div key={sec.id} className="flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <span className="px-3 py-1 rounded-lg bg-primary-tint border border-primary-border text-primary text-xs font-semibold">
                  {sec.title}
                </span>
                <span className="text-xs text-on-surface-muted uppercase">{sec.section_type}</span>
              </div>

              {sec.exercises.map((ex) => {
                const cols = ex.trackingColumns.length ? ex.trackingColumns : ["reps", "weight"];
                const rows = setsByEx[ex.exerciseId] ?? [];
                return (
                  <section
                    key={ex.id}
                    className="rounded-[20px] overflow-hidden border border-outline-subtle bg-surface-card-body"
                  >
                    {/* Header Band (#2C2F32) */}
                    <div className="bg-surface-card-header p-4 flex flex-col gap-2.5">
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => setInspectEx({ id: ex.exerciseId, yt: ex.techniqueVideo })}
                          className="w-11 h-11 rounded-xl bg-surface-media-stage flex items-center justify-center overflow-hidden shrink-0 cursor-pointer"
                          aria-label={`View How To for ${ex.name}`}
                        >
                          {ex.thumbnailUrl ? (
                            <img src={ex.thumbnailUrl} alt={ex.name} className="w-full h-full object-contain" />
                          ) : (
                            <Icon name="fitness_center" size={22} className="text-surface" />
                          )}
                        </button>
                        <div className="min-w-0 flex-1">
                          <h2 className="text-base font-semibold truncate">{ex.name}</h2>
                          <div className="flex flex-wrap gap-1.5 mt-1">
                            <span className="px-2 py-0.5 rounded-md bg-surface-card-elevated text-[11px] text-on-surface-secondary">
                              {ex.prescribedSets} sets
                            </span>
                            {ex.repRangeLabel && (
                              <span className="px-2 py-0.5 rounded-md bg-surface-card-elevated text-[11px] text-on-surface-secondary">
                                {ex.repRangeLabel}
                              </span>
                            )}
                            {ex.timeTargetLabel && (
                              <span className="px-2 py-0.5 rounded-md bg-surface-card-elevated text-[11px] text-on-surface-secondary">
                                {ex.timeTargetLabel}
                              </span>
                            )}
                            {ex.techniqueVideo && (
                              <button
                                type="button"
                                onClick={() => setInspectEx({ id: ex.exerciseId, yt: ex.techniqueVideo })}
                                className="px-2 py-0.5 rounded-md bg-primary-tint text-primary text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Icon name="smart_display" size={13} />
                                <span>Coach Video</span>
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                      {ex.coachCue && (
                        <p className="text-xs text-on-surface-secondary leading-relaxed">{ex.coachCue}</p>
                      )}
                    </div>

                    {/* Dynamic Logging Grid (#242528) */}
                    <div className="p-3.5 flex flex-col gap-2">
                      <div
                        className="grid items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-on-surface-muted text-center"
                        style={{ gridTemplateColumns: `36px repeat(${cols.length}, minmax(0, 1fr)) 40px` }}
                      >
                        <span>Set</span>
                        {cols.map((c) => (
                          <span key={c}>{c}</span>
                        ))}
                        <span />
                      </div>

                      {rows.map((row) => (
                        <div
                          key={row.setNumber}
                          className="grid items-center gap-2"
                          style={{ gridTemplateColumns: `36px repeat(${cols.length}, minmax(0, 1fr)) 40px` }}
                        >
                          <span className="h-7 rounded-md bg-surface-card-header text-xs font-semibold flex items-center justify-center tabular-nums">
                            {row.setNumber}
                          </span>
                          {cols.map((c) => {
                            const field: keyof SetRowState =
                              c === "weight" ? "weightKg" : c === "time" ? "timeSeconds" : c === "rir" ? "rir" : "reps";
                            return (
                              <input
                                key={c}
                                type="number"
                                inputMode="decimal"
                                value={String(row[field])}
                                onChange={(e) => updateCell(ex.exerciseId, row.setNumber, field, e.target.value)}
                                className={`h-10 rounded-xl bg-surface-input border border-outline-subtle text-center text-lg font-semibold tabular-nums focus:outline-none focus:border-primary ${
                                  row.isCompleted ? "text-on-surface" : "text-on-surface-secondary"
                                }`}
                              />
                            );
                          })}
                          <button
                            type="button"
                            onClick={() => void toggleSet(ex, row)}
                            aria-pressed={row.isCompleted}
                            aria-label={`Complete set ${row.setNumber}`}
                            className={`w-9 h-9 rounded-full flex items-center justify-center mx-auto transition-colors cursor-pointer ${
                              row.isCompleted
                                ? "bg-primary text-on-primary"
                                : "bg-surface-card-header border border-outline-strong text-on-surface-muted hover:border-primary"
                            }`}
                          >
                            <Icon name="check" size={18} />
                          </button>
                        </div>
                      ))}

                      <div className="flex items-center gap-2 pt-2">
                        <button
                          type="button"
                          onClick={() => addSet(ex.exerciseId)}
                          className="flex-1 h-9 rounded-full bg-surface-card-header hover:bg-surface-card-elevated text-xs font-semibold text-on-surface inline-flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <Icon name="add" size={16} />
                          <span>Add Set</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setInspectEx({ id: ex.exerciseId, yt: ex.techniqueVideo })}
                          className="h-9 px-4 rounded-full bg-surface-card-header hover:bg-surface-card-elevated text-xs font-semibold text-on-surface inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Icon name="show_chart" size={16} />
                          <span>History</span>
                        </button>
                      </div>
                    </div>
                  </section>
                );
              })}
            </div>
          ))}

          <button
            type="button"
            onClick={() => void finishWorkout(false)}
            className="w-full h-[52px] rounded-full bg-primary hover:bg-primary-hover text-on-primary font-semibold text-[15px] cursor-pointer"
          >
            Finish Workout
          </button>

          {/* Floating Rest Timer Dock */}
          {restSec !== null && (
            <div className="fixed bottom-20 md:bottom-4 left-4 right-4 max-w-xl mx-auto z-40 rounded-2xl bg-surface-card/95 backdrop-blur-xl border border-outline overflow-hidden shadow-2xl">
              <div className="h-1 bg-primary transition-all" style={{ width: `${Math.min(100, (restSec / 60) * 100)}%` }} />
              <div className="px-4 py-3 flex items-center justify-between">
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-on-surface-muted">
                    Rest Timer
                  </div>
                  <div className="text-2xl font-bold tabular-nums">{fmtTime(restSec)}</div>
                </div>
                <div className="flex items-center gap-1 bg-surface-card-elevated rounded-full p-1 border border-outline-subtle">
                  <button
                    type="button"
                    onClick={() => setRestSec((s) => Math.max(0, (s ?? 0) - 15))}
                    className="w-9 h-9 rounded-full hover:bg-surface-card-header flex items-center justify-center"
                    aria-label="Subtract 15 seconds"
                  >
                    <Icon name="remove" size={18} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setRestSec((s) => (s ?? 0) + 15)}
                    className="w-9 h-9 rounded-full hover:bg-surface-card-header flex items-center justify-center"
                    aria-label="Add 15 seconds"
                  >
                    <Icon name="add" size={18} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setRestPaused((p) => !p)}
                    className="w-9 h-9 rounded-full hover:bg-surface-card-header flex items-center justify-center"
                    aria-label={restPaused ? "Resume timer" : "Pause timer"}
                  >
                    <Icon name={restPaused ? "play_arrow" : "pause"} size={18} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setRestSec(null)}
                    className="w-9 h-9 rounded-full hover:bg-surface-card-header flex items-center justify-center text-on-surface-secondary"
                    aria-label="Dismiss timer"
                  >
                    <Icon name="close" size={18} />
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      ) : selectedSchemaId && routine ? (
        /* Routine Preview Sheet */
        <div className="flex flex-col gap-4">
          <button
            type="button"
            onClick={() => setSelectedSchemaId(null)}
            className="self-start h-9 px-3.5 rounded-full bg-surface-card border border-outline-subtle text-sm inline-flex items-center gap-1 text-on-surface-secondary hover:text-on-surface"
          >
            <Icon name="chevron_left" size={18} />
            <span>All Routines</span>
          </button>

          <div className="rounded-3xl overflow-hidden border border-outline-subtle bg-surface-card">
            <div className="bg-gradient-to-br from-header-gradient-start to-header-gradient-end p-6 text-on-primary">
              <span className="inline-block px-2.5 py-0.5 rounded-md bg-black/20 text-[11px] font-semibold uppercase tracking-wider mb-2">
                {routine.sections.reduce((acc, s) => acc + s.exercises.length, 0)} EXERCISES
              </span>
              <h1 className="text-2xl font-bold tracking-tight">{routine.title}</h1>
            </div>

            <div className="p-4 flex flex-col gap-3">
              {routine.sections.map((sec) => (
                <div key={sec.id} className="flex flex-col gap-2">
                  <span className="self-start px-2.5 py-0.5 rounded-md bg-primary-tint text-primary text-xs font-semibold">
                    {sec.title}
                  </span>
                  {sec.exercises.map((ex) => (
                    <button
                      key={ex.id}
                      type="button"
                      onClick={() => setInspectEx({ id: ex.exerciseId, yt: ex.techniqueVideo })}
                      className="w-full text-left bg-surface-card-elevated hover:bg-surface-card-header border border-outline-subtle rounded-2xl p-3 flex items-center gap-3 transition-colors cursor-pointer"
                    >
                      <div className="w-11 h-11 rounded-xl bg-surface-media-stage flex items-center justify-center shrink-0 overflow-hidden">
                        {ex.thumbnailUrl ? (
                          <img src={ex.thumbnailUrl} alt={ex.name} className="w-full h-full object-contain" />
                        ) : (
                          <Icon name="fitness_center" size={20} className="text-surface" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-semibold truncate">{ex.name}</div>
                        <div className="text-xs text-on-surface-secondary">
                          {ex.prescribedSets} sets {ex.repRangeLabel ? `· ${ex.repRangeLabel}` : ""}
                        </div>
                      </div>
                      <Icon name="chevron_right" size={20} className="text-on-surface-muted" />
                    </button>
                  ))}
                </div>
              ))}

              <button
                type="button"
                onClick={() => startSession.mutate(routine)}
                disabled={startSession.isPending}
                className="w-full h-[52px] mt-2 rounded-full bg-primary hover:bg-primary-hover text-on-primary font-semibold text-[15px] cursor-pointer"
              >
                {startSession.isPending ? "Starting…" : "Start Workout"}
              </button>
            </div>
          </div>
        </div>
      ) : (
        /* Assigned Workouts Directory */
        <>
          <h1 className="text-2xl font-bold tracking-tight">Workouts</h1>
          <div className="flex flex-col gap-3">
            {(listData?.workouts ?? []).map((w) => (
              <button
                key={w.assignment_id}
                type="button"
                onClick={() => setSelectedSchemaId(w.schema_id)}
                className="text-left rounded-3xl overflow-hidden bg-surface-card border border-outline-subtle hover:border-primary-border transition-colors cursor-pointer"
              >
                <div className="bg-gradient-to-r from-primary-tint to-surface-card-elevated p-5 flex items-center justify-between gap-4">
                  <div>
                    <span className="inline-block px-2.5 py-0.5 rounded-md bg-primary-tint border border-primary-border text-primary text-[11px] font-semibold uppercase tracking-wider mb-2">
                      {w.exercise_count} EXERCISES
                    </span>
                    <h2 className="text-lg font-bold">{w.title}</h2>
                    {w.workout_notes && (
                      <p className="text-xs text-on-surface-secondary mt-1 line-clamp-2">{w.workout_notes}</p>
                    )}
                  </div>
                  <span className="w-11 h-11 rounded-full bg-primary text-on-primary flex items-center justify-center shrink-0">
                    <Icon name="play_arrow" size={24} filled />
                  </span>
                </div>
              </button>
            ))}
            {listData && listData.workouts.length === 0 && (
              <div className="bg-surface-card border border-outline-subtle rounded-2xl p-8 text-center text-sm text-on-surface-muted">
                No workout routines assigned yet. Your coach will publish your program soon.
              </div>
            )}
          </div>
        </>
      )}

      <ExerciseDetailModal
        exerciseId={inspectEx?.id ?? null}
        routineTechniqueVideo={inspectEx?.yt ?? null}
        onClose={() => setInspectEx(null)}
      />

      <ModalDialog
        open={discardOpen}
        onClose={() => setDiscardOpen(false)}
        title="Discard Workout"
        maxWidthClass="max-w-sm"
      >
        <p className="text-sm text-on-surface-secondary mb-5">
          Are you sure you want to discard this workout session? Logged sets will not count toward PRs.
        </p>
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => setDiscardOpen(false)}
            className="h-11 rounded-full bg-surface-card-elevated text-sm font-semibold cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void finishWorkout(true)}
            className="h-11 rounded-full bg-destructive-tint text-destructive border border-destructive/30 text-sm font-semibold cursor-pointer"
          >
            Discard
          </button>
        </div>
      </ModalDialog>
    </div>
  );
}
