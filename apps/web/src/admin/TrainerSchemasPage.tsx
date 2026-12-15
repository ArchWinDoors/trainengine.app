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

const QUICK_WEIGHTS_KG = [0, 2.5, 5, 7.5, 10, 12.5, 15, 20, 25, 30, 40, 50];

interface DraftExercise {
  key: string;
  exerciseId: string;
  name: string;
  prescribedSets: string;
  repRangeLabel: string;
  rirTarget: string;
  targetWeightKg: string;
  restSeconds: string;
  coachCue: string;
  techniqueYoutubeUrl: string;
  trackingColumns: string[];
}

interface DraftSection {
  key: string;
  title: string;
  sectionType: "regular" | "superset" | "circuit";
  sectionNotes: string;
  exercises: DraftExercise[];
}

interface SchemaDetailResponse {
  schema: {
    id: string;
    title: string;
    workoutNotes: string | null;
    isTemplate: boolean;
    sections: Array<{
      id: string;
      title: string;
      sectionType: "regular" | "superset" | "circuit";
      sectionNotes: string | null;
      exercises: Array<{
        id: string;
        exerciseId: string;
        name: string;
        prescribedSets: number;
        repRangeLabel: string | null;
        rirTarget: string | null;
        targetWeightKg?: number | null;
        restSeconds: number | null;
        trackingColumns: string[];
        coachCue: string | null;
        techniqueYoutubeUrl: string | null;
      }>;
    }>;
  };
}

function uid() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function placeCursorStart(e: React.FocusEvent<HTMLInputElement>) {
  const el = e.currentTarget;
  requestAnimationFrame(() => {
    try {
      el.setSelectionRange(0, 0);
    } catch {
      // Ignore on unsupported input types
    }
  });
}

function makeDefaultSection(title = "Workout"): DraftSection {
  return {
    key: uid(),
    title,
    sectionType: "regular",
    sectionNotes: "",
    exercises: [],
  };
}

export function TrainerSchemasPage() {
  const qc = useQueryClient();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [loadingSchemaId, setLoadingSchemaId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [sections, setSections] = useState<DraftSection[]>(() => [makeDefaultSection("Workout")]);
  const [activeSectionIdx, setActiveSectionIdx] = useState(0);
  const [libSearch, setLibSearch] = useState("");
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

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

  function resetToNewPlan() {
    setEditingId(null);
    setTitle("");
    setNotes("");
    setSections([makeDefaultSection("Workout")]);
    setActiveSectionIdx(0);
    setErrMsg(null);
  }

  async function loadPlanForEdit(schemaId: string) {
    setLoadingSchemaId(schemaId);
    setErrMsg(null);
    setSavedMsg(null);
    try {
      const res = await apiFetch<SchemaDetailResponse>(`/api/trainer/schemas/${schemaId}`);
      const s = res.schema;
      setEditingId(s.id);
      setTitle(s.title);
      setNotes(s.workoutNotes ?? "");
      const loadedSections: DraftSection[] =
        s.sections.length > 0
          ? s.sections.map((sec) => ({
              key: sec.id || uid(),
              title: sec.title,
              sectionType: sec.sectionType || "regular",
              sectionNotes: sec.sectionNotes ?? "",
              exercises: sec.exercises.map((e) => ({
                key: e.id || uid(),
                exerciseId: e.exerciseId,
                name: e.name,
                prescribedSets: String(e.prescribedSets ?? 3),
                repRangeLabel: e.repRangeLabel ?? "",
                rirTarget: e.rirTarget ?? "",
                targetWeightKg:
                  e.targetWeightKg !== null && e.targetWeightKg !== undefined ? String(e.targetWeightKg) : "",
                restSeconds: String(e.restSeconds ?? 60),
                coachCue: e.coachCue ?? "",
                techniqueYoutubeUrl: e.techniqueYoutubeUrl ?? "",
                trackingColumns: e.trackingColumns?.length ? e.trackingColumns : ["reps", "weight"],
              })),
            }))
          : [makeDefaultSection("Workout")];
      setSections(loadedSections);
      setActiveSectionIdx(0);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : "Failed to load workout plan");
    } finally {
      setLoadingSchemaId(null);
    }
  }

  const saveSchema = useMutation({
    mutationFn: () => {
      const payload = {
        title: title.trim(),
        workoutNotes: notes.trim() || null,
        isTemplate: true,
        sections: sections.map((sec, sIdx) => ({
          title: sec.title.trim() || `Section ${sIdx + 1}`,
          sectionType: sec.sectionType,
          sectionNotes: sec.sectionNotes.trim() || null,
          sortOrder: sIdx,
          exercises: sec.exercises.map((e, idx) => {
            const parsedSets = Math.max(1, Math.min(20, Number.parseInt(e.prescribedSets, 10) || 1));
            const parsedRest = Math.max(0, Math.min(600, Number.parseInt(e.restSeconds, 10) || 60));
            const parsedWeight =
              e.targetWeightKg.trim() !== "" && Number.isFinite(Number(e.targetWeightKg))
                ? Math.max(0, Math.min(1000, Number(e.targetWeightKg)))
                : null;
            return {
              exerciseId: e.exerciseId,
              sortOrder: idx,
              prescribedSets: parsedSets,
              repRangeLabel: e.repRangeLabel.trim() || null,
              rirTarget: e.rirTarget.trim() || null,
              targetWeightKg: parsedWeight,
              restSeconds: parsedRest,
              trackingColumns: e.trackingColumns,
              coachCue: e.coachCue.trim() || null,
              techniqueYoutubeUrl: e.techniqueYoutubeUrl.trim() || null,
            };
          }),
        })),
      };

      if (editingId) {
        return apiFetch(`/api/trainer/schemas/${editingId}`, {
          method: "PUT",
          body: JSON.stringify(payload),
        });
      }
      return apiFetch("/api/trainer/schemas", {
        method: "POST",
        body: JSON.stringify(payload),
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["trainer-schemas"] });
      setErrMsg(null);
      if (editingId) {
        setSavedMsg("Workout plan updated! Any assigned clients will immediately see the latest changes.");
      } else {
        resetToNewPlan();
        setSavedMsg("Workout plan saved! You can now assign it from any Client 360° workspace.");
      }
    },
    onError: (err) => {
      setErrMsg(err instanceof Error ? err.message : "Could not save workout plan");
    },
  });

  const deleteSchema = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/trainer/schemas/${id}`, { method: "DELETE" }),
    onSuccess: (_data, deletedId) => {
      qc.invalidateQueries({ queryKey: ["trainer-schemas"] });
      if (editingId === deletedId) resetToNewPlan();
      setSavedMsg("Workout plan deleted.");
    },
  });

  function addExercise(ex: LibraryExercise) {
    const safeIdx = Math.min(activeSectionIdx, sections.length - 1);
    setSections((prev) =>
      prev.map((sec, idx) =>
        idx === safeIdx
          ? {
              ...sec,
              exercises: [
                ...sec.exercises,
                {
                  key: uid(),
                  exerciseId: ex.id,
                  name: ex.name,
                  prescribedSets: "3",
                  repRangeLabel: "10-12 reps",
                  rirTarget: "2",
                  targetWeightKg: "",
                  restSeconds: "60",
                  coachCue: "",
                  techniqueYoutubeUrl: "",
                  trackingColumns: ex.defaultMetrics.length ? ex.defaultMetrics : ["reps", "weight"],
                },
              ],
            }
          : sec
      )
    );
  }

  function updateSection(sIdx: number, patch: Partial<DraftSection>) {
    setSections((prev) => prev.map((sec, i) => (i === sIdx ? { ...sec, ...patch } : sec)));
  }

  function updateExercise(sIdx: number, eIdx: number, patch: Partial<DraftExercise>) {
    setSections((prev) =>
      prev.map((sec, i) =>
        i === sIdx
          ? {
              ...sec,
              exercises: sec.exercises.map((item, j) => (j === eIdx ? { ...item, ...patch } : item)),
            }
          : sec
      )
    );
  }

  function removeExercise(sIdx: number, eIdx: number) {
    setSections((prev) =>
      prev.map((sec, i) =>
        i === sIdx ? { ...sec, exercises: sec.exercises.filter((_, j) => j !== eIdx) } : sec
      )
    );
  }

  function moveExercise(sIdx: number, eIdx: number, dir: -1 | 1) {
    setSections((prev) =>
      prev.map((sec, i) => {
        if (i !== sIdx) return sec;
        const target = eIdx + dir;
        if (target < 0 || target >= sec.exercises.length) return sec;
        const next = [...sec.exercises];
        const [item] = next.splice(eIdx, 1);
        next.splice(target, 0, item);
        return { ...sec, exercises: next };
      })
    );
  }

  const totalExercises = sections.reduce((sum, s) => sum + s.exercises.length, 0);
  const filteredLib = (libData?.exercises ?? []).filter((ex) => {
    const q = libSearch.trim().toLowerCase();
    if (!q) return true;
    return ex.name.toLowerCase().includes(q) || ex.category.toLowerCase().includes(q);
  });

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Workout Plan Builder</h1>
          <p className="text-sm text-on-surface-secondary">
            Compose or edit reusable workout plans from the Exercise Library and attach YouTube technique links.
          </p>
        </div>
        {editingId && (
          <button
            type="button"
            onClick={resetToNewPlan}
            className="h-10 px-4 rounded-full bg-surface-card border border-outline-subtle hover:border-primary text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Icon name="add" size={18} />
            <span>New Plan</span>
          </button>
        )}
      </div>

      {savedMsg && (
        <div className="p-3.5 rounded-2xl bg-success-tint border border-success/30 text-success text-sm flex items-center justify-between gap-2">
          <span>{savedMsg}</span>
          <button type="button" onClick={() => setSavedMsg(null)} className="cursor-pointer">
            <Icon name="close" size={16} />
          </button>
        </div>
      )}
      {errMsg && (
        <div className="p-3.5 rounded-2xl bg-destructive-tint border border-destructive/30 text-destructive text-sm">
          {errMsg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left 4 cols: Saved Plans (Click to Edit) + Exercise Library */}
        <div className="lg:col-span-4 flex flex-col gap-5">
          <section className="bg-surface-card border border-outline-subtle rounded-[20px] p-4 flex flex-col gap-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">Saved Plans</h2>
              <span className="text-[11px] text-on-surface-muted">Click to edit</span>
            </div>
            {(schemasData?.schemas ?? []).length === 0 ? (
              <p className="text-xs text-on-surface-muted py-2">No saved plans yet.</p>
            ) : (
              (schemasData?.schemas ?? []).map((s) => {
                const isEditing = editingId === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => void loadPlanForEdit(s.id)}
                    className={`w-full text-left border rounded-xl p-3 flex items-center justify-between gap-2 text-sm transition-colors cursor-pointer ${
                      isEditing
                        ? "bg-primary-tint/50 border-primary-border"
                        : "bg-surface-card-elevated border-outline-subtle hover:border-primary/50"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-semibold truncate flex items-center gap-1.5">
                        <span className="truncate">{s.title}</span>
                        {isEditing && (
                          <span className="px-1.5 py-0.5 rounded bg-primary text-on-primary text-[10px] font-bold shrink-0">
                            Editing
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-on-surface-muted tabular-nums mt-0.5">
                        {s.exercise_count} ex · {s.assigned_clients} clients
                      </div>
                    </div>
                    <span className="text-xs font-semibold text-primary inline-flex items-center gap-1 shrink-0">
                      {loadingSchemaId === s.id ? (
                        "…"
                      ) : (
                        <>
                          <Icon name="edit" size={15} />
                          <span>Edit</span>
                        </>
                      )}
                    </span>
                  </button>
                );
              })
            )}
          </section>

          <section className="bg-surface-card border border-outline-subtle rounded-[20px] p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold">Exercise Library</h2>
              <span className="text-[11px] text-primary font-medium truncate">
                Adds to: {sections[Math.min(activeSectionIdx, sections.length - 1)]?.title || "Section"}
              </span>
            </div>
            <input
              value={libSearch}
              onChange={(e) => setLibSearch(e.target.value)}
              placeholder="Search exercises…"
              className="h-9 rounded-xl bg-surface-input border border-outline-subtle px-3 text-xs"
            />
            <div className="flex flex-col gap-2 max-h-80 overflow-y-auto">
              {filteredLib.map((ex) => (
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
        </div>

        {/* Right 8 cols: Workout Plan Composer / Editor */}
        <section className="lg:col-span-8 bg-surface-card border border-outline-subtle rounded-[20px] p-5 flex flex-col gap-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold">
              {editingId ? "Editing Saved Workout Plan" : "Create New Workout Plan"}
            </h2>
            {editingId && (
              <button
                type="button"
                onClick={() => {
                  if (window.confirm(`Delete "${title}"? This removes it from future workouts.`)) {
                    deleteSchema.mutate(editingId);
                  }
                }}
                disabled={deleteSchema.isPending}
                className="h-8 px-3 rounded-full bg-destructive-tint text-destructive text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <Icon name="delete_outline" size={15} />
                <span>Delete Plan</span>
              </button>
            )}
          </div>

          <div className="flex flex-col gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-on-surface-secondary">Plan Title</span>
              <input
                required
                placeholder="e.g. At Home, PUSH"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="h-11 rounded-xl bg-surface-input border border-outline-subtle px-3.5 text-sm font-semibold"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-on-surface-secondary">Workout Notes (shown to client)</span>
              <textarea
                rows={2}
                placeholder="e.g. RIR guidance, tempo reminders, warm-up cues…"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full rounded-xl bg-surface-input border border-outline-subtle p-3 text-sm"
              />
            </label>
          </div>

          {/* Multi-Section Builder */}
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-on-surface-muted">
                Workout Sections ({sections.length})
              </span>
              <button
                type="button"
                onClick={() => {
                  setSections((prev) => [...prev, makeDefaultSection(`Section ${prev.length + 1}`)]);
                  setActiveSectionIdx(sections.length);
                }}
                className="h-8 px-3 rounded-full bg-primary-tint border border-primary-border text-primary text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <Icon name="add" size={15} />
                <span>Add Section</span>
              </button>
            </div>

            {sections.map((sec, sIdx) => {
              const isTarget = activeSectionIdx === sIdx;
              return (
                <div
                  key={sec.key}
                  onClick={() => setActiveSectionIdx(sIdx)}
                  className={`rounded-2xl border p-4 flex flex-col gap-3.5 transition-colors ${
                    isTarget
                      ? "border-primary-border bg-surface-card-elevated/40"
                      : "border-outline-subtle bg-surface"
                  }`}
                >
                  <div className="grid sm:grid-cols-12 gap-2.5 items-end">
                    <label className="sm:col-span-6 flex flex-col gap-1">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-muted">
                        Section Name
                      </span>
                      <input
                        placeholder="e.g. Warmup, Workout, Cooldown"
                        value={sec.title}
                        onChange={(e) => updateSection(sIdx, { title: e.target.value })}
                        className="h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm font-semibold"
                      />
                    </label>
                    <label className="sm:col-span-4 flex flex-col gap-1">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-muted">
                        Section Format
                      </span>
                      <select
                        value={sec.sectionType}
                        onChange={(e) =>
                          updateSection(sIdx, {
                            sectionType: e.target.value as "regular" | "superset" | "circuit",
                          })
                        }
                        className="h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm"
                      >
                        <option value="regular">Regular</option>
                        <option value="superset">Superset</option>
                        <option value="circuit">Circuit</option>
                      </select>
                    </label>
                    <div className="sm:col-span-2 flex justify-end">
                      {sections.length > 1 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSections((prev) => prev.filter((_, idx) => idx !== sIdx));
                            setActiveSectionIdx((cur) => Math.max(0, cur - 1));
                          }}
                          className="h-10 px-3 rounded-xl bg-destructive-tint text-destructive text-xs font-semibold cursor-pointer"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </div>

                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-muted">
                      Section Notes (optional)
                    </span>
                    <input
                      placeholder="Optional instructions for this section…"
                      value={sec.sectionNotes}
                      onChange={(e) => updateSection(sIdx, { sectionNotes: e.target.value })}
                      className="h-9 rounded-xl bg-surface-input border border-outline-subtle px-3 text-xs"
                    />
                  </label>

                  {/* Exercises inside section */}
                  <div className="flex flex-col gap-3">
                    {sec.exercises.map((ex, i) => {
                      const ytValid = ex.techniqueYoutubeUrl ? parseYouTubeInput(ex.techniqueYoutubeUrl) : null;
                      const setsNum = Math.max(1, Math.min(10, Number.parseInt(ex.prescribedSets, 10) || 1));
                      const rirNum = Math.max(0, Math.min(10, Number.parseInt(ex.rirTarget, 10) || 0));
                      return (
                        <div
                          key={ex.key}
                          className="bg-surface-card-elevated border border-outline-subtle rounded-2xl p-4 flex flex-col gap-3"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-sm">
                              {i + 1}. {ex.name}
                            </span>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                disabled={i === 0}
                                onClick={() => moveExercise(sIdx, i, -1)}
                                aria-label={`Move ${ex.name} up`}
                                className="w-7 h-7 rounded-full hover:bg-surface-card-header disabled:opacity-30 flex items-center justify-center cursor-pointer"
                              >
                                <Icon name="arrow_upward" size={14} />
                              </button>
                              <button
                                type="button"
                                disabled={i === sec.exercises.length - 1}
                                onClick={() => moveExercise(sIdx, i, 1)}
                                aria-label={`Move ${ex.name} down`}
                                className="w-7 h-7 rounded-full hover:bg-surface-card-header disabled:opacity-30 flex items-center justify-center cursor-pointer"
                              >
                                <Icon name="arrow_downward" size={14} />
                              </button>
                              <button
                                type="button"
                                onClick={() => removeExercise(sIdx, i)}
                                className="text-destructive text-xs font-semibold px-2 py-1 rounded-lg hover:bg-destructive-tint cursor-pointer"
                              >
                                Remove
                              </button>
                            </div>
                          </div>

                          {/* Labeled Sets (slider + input), Rep Range, Target RIR (slider + input), Rest */}
                          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                            <div className="sm:col-span-3 flex flex-col gap-1">
                              <div className="flex items-center justify-between">
                                <label className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-muted">
                                  Sets
                                </label>
                                <span className="text-[11px] text-primary font-semibold tabular-nums">
                                  {setsNum}
                                </span>
                              </div>
                              <input
                                type="text"
                                inputMode="numeric"
                                pattern="[0-9]*"
                                value={ex.prescribedSets}
                                onFocus={placeCursorStart}
                                onChange={(e) =>
                                  updateExercise(sIdx, i, {
                                    prescribedSets: e.target.value.replace(/[^0-9]/g, "").slice(0, 2),
                                  })
                                }
                                placeholder="3"
                                className="h-9 rounded-lg bg-surface-input border border-outline-subtle px-3 text-xs tabular-nums"
                              />
                              <input
                                type="range"
                                min={1}
                                max={10}
                                value={setsNum}
                                onChange={(e) => updateExercise(sIdx, i, { prescribedSets: e.target.value })}
                                aria-label={`Sets slider for ${ex.name}`}
                                className="w-full accent-primary h-1.5 cursor-pointer"
                              />
                            </div>

                            <label className="sm:col-span-4 flex flex-col gap-1">
                              <span className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-muted">
                                Rep Range / Time
                              </span>
                              <input
                                value={ex.repRangeLabel}
                                onFocus={placeCursorStart}
                                onChange={(e) => updateExercise(sIdx, i, { repRangeLabel: e.target.value })}
                                placeholder="e.g. 10-12 reps"
                                className="h-9 rounded-lg bg-surface-input border border-outline-subtle px-3 text-xs"
                              />
                            </label>

                            <div className="sm:col-span-3 flex flex-col gap-1">
                              <div className="flex items-center justify-between">
                                <label className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-muted">
                                  Target RIR
                                </label>
                                <span className="text-[11px] text-primary font-semibold tabular-nums">
                                  {ex.rirTarget || "0"}
                                </span>
                              </div>
                              <input
                                type="text"
                                inputMode="numeric"
                                pattern="[0-9]*"
                                value={ex.rirTarget}
                                onFocus={placeCursorStart}
                                onChange={(e) =>
                                  updateExercise(sIdx, i, {
                                    rirTarget: e.target.value.replace(/[^0-9.\-]/g, "").slice(0, 6),
                                  })
                                }
                                placeholder="2"
                                className="h-9 rounded-lg bg-surface-input border border-outline-subtle px-3 text-xs tabular-nums"
                              />
                              <input
                                type="range"
                                min={0}
                                max={10}
                                value={rirNum}
                                onChange={(e) => updateExercise(sIdx, i, { rirTarget: e.target.value })}
                                aria-label={`Target RIR slider for ${ex.name}`}
                                className="w-full accent-primary h-1.5 cursor-pointer"
                              />
                            </div>

                            <label className="sm:col-span-2 flex flex-col gap-1">
                              <span className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-muted">
                                Rest (s)
                              </span>
                              <input
                                type="text"
                                inputMode="numeric"
                                pattern="[0-9]*"
                                value={ex.restSeconds}
                                onFocus={placeCursorStart}
                                onChange={(e) =>
                                  updateExercise(sIdx, i, {
                                    restSeconds: e.target.value.replace(/[^0-9]/g, "").slice(0, 3),
                                  })
                                }
                                placeholder="60"
                                className="h-9 rounded-lg bg-surface-input border border-outline-subtle px-3 text-xs tabular-nums"
                              />
                            </label>
                          </div>

                          {/* Quick Target Weight (kg) Picker */}
                          <div className="flex flex-col gap-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-muted">
                                Target Weight (kg)
                              </span>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    const cur = Number(ex.targetWeightKg) || 0;
                                    const next = Math.max(0, Math.round((cur - 2.5) * 10) / 10);
                                    updateExercise(sIdx, i, { targetWeightKg: String(next) });
                                  }}
                                  className="h-7 px-2 rounded-lg bg-surface-card border border-outline-subtle text-[11px] font-semibold hover:border-primary cursor-pointer tabular-nums"
                                >
                                  -2.5
                                </button>
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  value={ex.targetWeightKg}
                                  onFocus={placeCursorStart}
                                  onChange={(e) =>
                                    updateExercise(sIdx, i, {
                                      targetWeightKg: e.target.value.replace(/[^0-9.]/g, "").slice(0, 6),
                                    })
                                  }
                                  placeholder="Optional kg"
                                  className="w-20 h-7 rounded-lg bg-surface-input border border-outline-subtle px-2 text-center text-xs font-semibold tabular-nums"
                                />
                                <button
                                  type="button"
                                  onClick={() => {
                                    const cur = Number(ex.targetWeightKg) || 0;
                                    const next = Math.min(1000, Math.round((cur + 2.5) * 10) / 10);
                                    updateExercise(sIdx, i, { targetWeightKg: String(next) });
                                  }}
                                  className="h-7 px-2 rounded-lg bg-surface-card border border-outline-subtle text-[11px] font-semibold hover:border-primary cursor-pointer tabular-nums"
                                >
                                  +2.5
                                </button>
                              </div>
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {QUICK_WEIGHTS_KG.map((w) => {
                                const isSelected =
                                  ex.targetWeightKg !== "" && Number(ex.targetWeightKg) === w;
                                return (
                                  <button
                                    key={w}
                                    type="button"
                                    onClick={() =>
                                      updateExercise(sIdx, i, {
                                        targetWeightKg: isSelected ? "" : String(w),
                                      })
                                    }
                                    className={`h-7 px-2.5 rounded-full text-[11px] font-semibold tabular-nums cursor-pointer transition-colors ${
                                      isSelected
                                        ? "bg-primary text-on-primary"
                                        : "bg-surface-card border border-outline-subtle text-on-surface-secondary hover:border-primary hover:text-on-surface"
                                    }`}
                                  >
                                    {w === 0 ? "BW" : `${w} kg`}
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          <label className="flex flex-col gap-1">
                            <span className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-muted">
                              Coaching Cue
                            </span>
                            <input
                              value={ex.coachCue}
                              onChange={(e) => updateExercise(sIdx, i, { coachCue: e.target.value })}
                              placeholder="e.g. Keep elbow locked in place"
                              className="h-9 rounded-lg bg-surface-input border border-outline-subtle px-3 text-xs"
                            />
                          </label>

                          <div className="flex flex-col gap-1">
                            <span className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-muted">
                              YouTube Technique Link (optional)
                            </span>
                            <div className="flex items-center gap-2">
                              <input
                                value={ex.techniqueYoutubeUrl}
                                onChange={(e) => updateExercise(sIdx, i, { techniqueYoutubeUrl: e.target.value })}
                                placeholder="Paste watch, youtu.be, or Shorts URL"
                                className="flex-1 h-9 rounded-lg bg-surface-input border border-outline-subtle px-3 text-xs"
                              />
                              {ytValid && (
                                <span className="px-2.5 py-1 rounded-full bg-success-tint text-success text-[11px] font-semibold shrink-0">
                                  YouTube Linked
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                    {sec.exercises.length === 0 && (
                      <div className="py-7 text-center text-xs text-on-surface-muted border border-dashed border-outline rounded-2xl">
                        Click exercises from the library on the left to add them to <strong>{sec.title || "this section"}</strong>.
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <button
            type="button"
            disabled={!title.trim() || totalExercises === 0 || saveSchema.isPending}
            onClick={() => saveSchema.mutate()}
            className="h-12 rounded-full bg-primary hover:bg-primary-hover disabled:opacity-50 text-on-primary text-sm font-semibold cursor-pointer"
          >
            {saveSchema.isPending
              ? editingId
                ? "Updating Plan…"
                : "Saving Plan…"
              : editingId
                ? "Update Workout Plan"
                : "Save Workout Plan"}
          </button>
        </section>
      </div>
    </div>
  );
}
