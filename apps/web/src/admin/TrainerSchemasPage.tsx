import { parseYouTubeInput } from "@trainengine/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import React, { useMemo, useState } from "react";
import { Icon } from "../components/Icon";
import { ModalDialog } from "../components/ModalDialog";
import { apiFetch } from "../lib/api";

interface LibraryExercise {
  id: string;
  name: string;
  category: string;
  thumbnailUrl: string | null;
  defaultMetrics: string[];
}

interface SavedSchemaSummary {
  id: string;
  title: string;
  exercise_count: number;
  assigned_clients: number;
  assigned_client_list?: Array<{ id: string; fullName: string }>;
}

interface ClientOption {
  id: string;
  full_name: string;
  email: string;
}

const QUICK_WEIGHTS_KG = [0, 2.5, 5, 7.5, 10, 12.5, 15, 20, 25, 30, 40, 50];
const EXERCISE_CATEGORIES = ["all", "strength", "mobility", "core", "cardio", "rehab"] as const;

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
  const [savedPlansMinimized, setSavedPlansMinimized] = useState(false);
  const [planSearch, setPlanSearch] = useState("");
  const [clientFilter, setClientFilter] = useState<string>("all");
  const [libSearch, setLibSearch] = useState("");
  const [libCategory, setLibCategory] = useState<(typeof EXERCISE_CATEGORIES)[number]>("all");
  const [dupTarget, setDupTarget] = useState<{ id: string; title: string } | null>(null);
  const [dupTitle, setDupTitle] = useState("");
  const [collapsedExKeys, setCollapsedExKeys] = useState<Record<string, boolean>>({});
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const { data: schemasData } = useQuery({
    queryKey: ["trainer-schemas"],
    queryFn: () => apiFetch<{ schemas: SavedSchemaSummary[] }>("/api/trainer/schemas"),
  });

  const { data: clientsData } = useQuery({
    queryKey: ["trainer-clients"],
    queryFn: () => apiFetch<{ clients: ClientOption[] }>("/api/trainer/clients"),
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
    setCollapsedExKeys({});
    setErrMsg(null);
  }

  function openDuplicateModal(target: { id: string; title: string }) {
    setDupTarget(target);
    setDupTitle(`${target.title} (Copy)`);
  }

  function toggleExerciseCollapse(exKey: string) {
    setCollapsedExKeys((prev) => ({ ...prev, [exKey]: !prev[exKey] }));
  }

  function setSectionExercisesCollapsed(sec: DraftSection, collapsed: boolean) {
    setCollapsedExKeys((prev) => {
      const next = { ...prev };
      for (const ex of sec.exercises) next[ex.key] = collapsed;
      return next;
    });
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
      setCollapsedExKeys({});
      // Auto-minimize Saved Plans while editing so Exercise Library is immediately visible
      setSavedPlansMinimized(true);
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

  const duplicateSchema = useMutation({
    mutationFn: ({ id, newTitle }: { id: string; newTitle: string }) =>
      apiFetch<{ id: string; title: string }>(`/api/trainer/schemas/${id}/duplicate`, {
        method: "POST",
        body: JSON.stringify({ title: newTitle.trim() || undefined }),
      }),
    onSuccess: (created) => {
      qc.invalidateQueries({ queryKey: ["trainer-schemas"] });
      setDupTarget(null);
      setDupTitle("");
      void loadPlanForEdit(created.id).then(() => {
        setSavedMsg(`Duplicated plan as "${created.title}". You can now customize and save your changes.`);
      });
    },
    onError: (err) => {
      setErrMsg(err instanceof Error ? err.message : "Could not duplicate workout plan");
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

  const sortedClients = useMemo(
    () =>
      [...(clientsData?.clients ?? [])].sort((a, b) =>
        a.full_name.localeCompare(b.full_name, undefined, { sensitivity: "base" })
      ),
    [clientsData?.clients]
  );

  const filteredSchemas = useMemo(() => {
    const q = planSearch.trim().toLowerCase();
    return [...(schemasData?.schemas ?? [])]
      .sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: "base" }))
      .filter((s) => {
        if (q && !s.title.toLowerCase().includes(q)) return false;
        const assignedList = s.assigned_client_list ?? [];
        if (clientFilter === "unassigned") return assignedList.length === 0;
        if (clientFilter !== "all") {
          return assignedList.some((c) => c.id === clientFilter);
        }
        return true;
      });
  }, [schemasData?.schemas, planSearch, clientFilter]);

  const filteredLib = useMemo(() => {
    const q = libSearch.trim().toLowerCase();
    return (libData?.exercises ?? []).filter((ex) => {
      if (libCategory !== "all" && ex.category.toLowerCase() !== libCategory) return false;
      if (!q) return true;
      return ex.name.toLowerCase().includes(q) || ex.category.toLowerCase().includes(q);
    });
  }, [libData?.exercises, libSearch, libCategory]);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Workout Plan Builder</h1>
          <p className="text-sm text-on-surface-secondary">
            Compose, duplicate, or edit reusable workout plans from the Exercise Library and attach YouTube technique links.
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

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left 4 cols: Minimizable Saved Plans (A-Z, Client Filter, Duplicate) + Sticky Exercise Library */}
        <div className="lg:col-span-4 flex flex-col gap-4 lg:sticky lg:top-6">
          <section className="bg-surface-card border border-outline-subtle rounded-[20px] p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <h2 className="text-base font-semibold truncate">Saved Plans</h2>
                <span className="px-2 py-0.5 rounded-full bg-surface-card-elevated border border-outline-subtle text-[11px] font-semibold text-on-surface-secondary tabular-nums shrink-0">
                  {filteredSchemas.length}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSavedPlansMinimized((v) => !v)}
                aria-expanded={!savedPlansMinimized}
                className="h-7 px-2.5 rounded-full bg-surface-card-elevated hover:bg-surface-card-header border border-outline-subtle text-[11px] font-semibold text-on-surface-secondary hover:text-on-surface inline-flex items-center gap-1 cursor-pointer shrink-0 transition-colors"
              >
                <Icon name={savedPlansMinimized ? "expand_more" : "expand_less"} size={15} />
                <span>{savedPlansMinimized ? "Show Plans" : "Minimize"}</span>
              </button>
            </div>

            {savedPlansMinimized ? (
              <div className="flex items-center justify-between gap-2 rounded-xl bg-surface-card-elevated/70 border border-outline-subtle px-3 py-2 text-xs">
                <div className="min-w-0">
                  {editingId ? (
                    <span className="text-on-surface-secondary">
                      Editing <strong className="text-on-surface">{title || "Untitled Plan"}</strong>
                    </span>
                  ) : (
                    <span className="text-on-surface-muted">
                      Saved plans minimized — Exercise Library expanded below
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setSavedPlansMinimized(false)}
                  className="text-primary font-semibold hover:underline shrink-0 cursor-pointer"
                >
                  Browse
                </button>
              </div>
            ) : (
              <>
                <div className="flex flex-col gap-2">
                  <div className="relative">
                    <Icon
                      name="search"
                      size={16}
                      className="text-on-surface-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    />
                    <input
                      value={planSearch}
                      onChange={(e) => setPlanSearch(e.target.value)}
                      placeholder="Search plans (A–Z)…"
                      className="w-full h-9 rounded-xl bg-surface-input border border-outline-subtle pl-8 pr-3 text-xs"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      aria-label="Filter saved plans by assigned client"
                      value={clientFilter}
                      onChange={(e) => setClientFilter(e.target.value)}
                      className="flex-1 h-9 rounded-xl bg-surface-input border border-outline-subtle px-3 text-xs"
                    >
                      <option value="all">All Clients ({(schemasData?.schemas ?? []).length})</option>
                      <option value="unassigned">Unassigned Plans</option>
                      {sortedClients.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.full_name}
                        </option>
                      ))}
                    </select>
                    {(clientFilter !== "all" || planSearch.trim() !== "") && (
                      <button
                        type="button"
                        onClick={() => {
                          setClientFilter("all");
                          setPlanSearch("");
                        }}
                        className="h-9 px-2.5 rounded-xl bg-surface-card-elevated border border-outline-subtle text-[11px] font-semibold text-on-surface-secondary hover:text-on-surface cursor-pointer shrink-0"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                </div>

                {filteredSchemas.length === 0 ? (
                  <p className="text-xs text-on-surface-muted py-2">
                    {(schemasData?.schemas ?? []).length === 0
                      ? "No saved plans yet."
                      : "No plans match the current client or search filter."}
                  </p>
                ) : (
                  <div className="flex flex-col gap-2 max-h-72 overflow-y-auto pr-0.5">
                    {filteredSchemas.map((s) => {
                      const isEditing = editingId === s.id;
                      const assigned = s.assigned_client_list ?? [];
                      return (
                        <div
                          key={s.id}
                          className={`w-full border rounded-xl p-2.5 flex items-center justify-between gap-2 text-sm transition-colors ${
                            isEditing
                              ? "bg-primary-tint/50 border-primary-border"
                              : "bg-surface-card-elevated border-outline-subtle hover:border-primary/50"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => void loadPlanForEdit(s.id)}
                            className="flex-1 min-w-0 text-left cursor-pointer"
                          >
                            <div className="font-semibold truncate flex items-center gap-1.5">
                              <span className="truncate">{s.title}</span>
                              {isEditing && (
                                <span className="px-1.5 py-0.5 rounded bg-primary text-on-primary text-[10px] font-bold shrink-0">
                                  Editing
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-on-surface-muted tabular-nums mt-0.5">
                              {s.exercise_count} ex · {s.assigned_clients}{" "}
                              {s.assigned_clients === 1 ? "client" : "clients"}
                            </div>
                            {assigned.length > 0 && (
                              <div className="flex flex-wrap gap-1 mt-1.5">
                                {assigned.slice(0, 3).map((c) => (
                                  <span
                                    key={c.id}
                                    className="px-1.5 py-0.5 rounded-md bg-surface-card border border-outline-subtle text-[10px] font-medium text-on-surface-secondary truncate max-w-[115px]"
                                  >
                                    {c.fullName}
                                  </span>
                                ))}
                                {assigned.length > 3 && (
                                  <span className="px-1.5 py-0.5 rounded-md bg-surface-card border border-outline-subtle text-[10px] font-semibold text-on-surface-muted">
                                    +{assigned.length - 3}
                                  </span>
                                )}
                              </div>
                            )}
                          </button>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openDuplicateModal({ id: s.id, title: s.title });
                              }}
                              title={`Duplicate "${s.title}"`}
                              aria-label={`Duplicate ${s.title}`}
                              className="w-8 h-8 rounded-lg bg-surface-card hover:bg-surface-card-header border border-outline-subtle flex items-center justify-center text-on-surface-secondary hover:text-primary transition-colors cursor-pointer"
                            >
                              <Icon name="content_copy" size={15} />
                            </button>
                            <button
                              type="button"
                              onClick={() => void loadPlanForEdit(s.id)}
                              title={`Edit "${s.title}"`}
                              aria-label={`Edit ${s.title}`}
                              className="w-8 h-8 rounded-lg bg-surface-card hover:bg-surface-card-header border border-outline-subtle flex items-center justify-center text-primary transition-colors cursor-pointer"
                            >
                              {loadingSchemaId === s.id ? (
                                <span className="text-xs font-bold">…</span>
                              ) : (
                                <Icon name="edit" size={15} />
                              )}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </section>

          <section className="bg-surface-card border border-outline-subtle rounded-[20px] p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold">Exercise Library</h2>
              <span className="text-[11px] text-primary font-medium truncate">
                Adds to: {sections[Math.min(activeSectionIdx, sections.length - 1)]?.title || "Section"}
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {EXERCISE_CATEGORIES.map((cat) => {
                const active = libCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setLibCategory(cat)}
                    className={`h-7 px-2.5 rounded-full text-[11px] font-semibold capitalize transition-colors cursor-pointer ${
                      active
                        ? "bg-primary text-on-primary"
                        : "bg-surface-card-elevated border border-outline-subtle text-on-surface-secondary hover:text-on-surface"
                    }`}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>
            <div className="relative">
              <Icon
                name="search"
                size={16}
                className="text-on-surface-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              />
              <input
                value={libSearch}
                onChange={(e) => setLibSearch(e.target.value)}
                placeholder="Search exercises…"
                className="w-full h-9 rounded-xl bg-surface-input border border-outline-subtle pl-8 pr-3 text-xs"
              />
            </div>
            <div
              className={`flex flex-col gap-2 overflow-y-auto pr-0.5 ${
                savedPlansMinimized ? "max-h-[calc(100vh-22rem)] min-h-[260px]" : "max-h-80"
              }`}
            >
              {filteredLib.length === 0 ? (
                <p className="text-xs text-on-surface-muted py-4 text-center">No exercises match your search.</p>
              ) : (
                filteredLib.map((ex) => (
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
                ))
              )}
            </div>
          </section>
        </div>

        {/* Right 8 cols: Workout Plan Composer / Editor */}
        <section className="lg:col-span-8 bg-surface-card border border-outline-subtle rounded-[20px] p-5 flex flex-col gap-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold">
              {editingId ? "Editing Saved Workout Plan" : "Create New Workout Plan"}
            </h2>
            {editingId && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => openDuplicateModal({ id: editingId, title: title || "Workout Plan" })}
                  className="h-8 px-3 rounded-full bg-surface-card-elevated hover:bg-surface-card-header border border-outline-subtle text-on-surface text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <Icon name="content_copy" size={14} />
                  <span>Duplicate</span>
                </button>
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
              </div>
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
                    {sec.exercises.length >= 2 && (
                      <div className="flex items-center justify-between text-[11px] text-on-surface-muted px-0.5">
                        <span className="tabular-nums">{sec.exercises.length} exercises</span>
                        {(() => {
                          const allCollapsed = sec.exercises.every((item) => collapsedExKeys[item.key]);
                          return (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSectionExercisesCollapsed(sec, !allCollapsed);
                              }}
                              className="font-semibold text-on-surface-secondary hover:text-primary inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Icon name={allCollapsed ? "unfold_more" : "unfold_less"} size={14} />
                              <span>{allCollapsed ? "Expand All" : "Collapse All"}</span>
                            </button>
                          );
                        })()}
                      </div>
                    )}
                    {sec.exercises.map((ex, i) => {
                      const ytValid = ex.techniqueYoutubeUrl ? parseYouTubeInput(ex.techniqueYoutubeUrl) : null;
                      const setsNum = Math.max(1, Math.min(10, Number.parseInt(ex.prescribedSets, 10) || 1));
                      const rirNum = Math.max(0, Math.min(10, Number.parseInt(ex.rirTarget, 10) || 0));
                      const isCollapsed = Boolean(collapsedExKeys[ex.key]);
                      const weightLabel =
                        ex.targetWeightKg.trim() !== ""
                          ? Number(ex.targetWeightKg) === 0
                            ? "BW"
                            : `${ex.targetWeightKg} kg`
                          : null;
                      return (
                        <div
                          key={ex.key}
                          className="bg-surface-card-elevated border border-outline-subtle rounded-2xl p-4 flex flex-col gap-3"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => toggleExerciseCollapse(ex.key)}
                              aria-expanded={!isCollapsed}
                              className="flex-1 min-w-0 flex items-center gap-2 text-left cursor-pointer"
                            >
                              <Icon
                                name={isCollapsed ? "chevron_right" : "expand_more"}
                                size={18}
                                className="text-on-surface-muted shrink-0"
                              />
                              <div className="min-w-0">
                                <span className="font-semibold text-sm block truncate">
                                  {i + 1}. {ex.name}
                                </span>
                                {isCollapsed && (
                                  <span className="text-[11px] text-on-surface-muted tabular-nums block truncate mt-0.5">
                                    {ex.prescribedSets || "3"} sets
                                    {ex.repRangeLabel ? ` · ${ex.repRangeLabel}` : ""}
                                    {weightLabel ? ` · ${weightLabel}` : ""}
                                    {ex.rirTarget ? ` · RIR ${ex.rirTarget}` : ""}
                                    {ex.restSeconds ? ` · ${ex.restSeconds}s rest` : ""}
                                  </span>
                                )}
                              </div>
                            </button>
                            <div className="flex items-center gap-1 shrink-0">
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

                          {!isCollapsed && (
                            <>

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
                            </>
                          )}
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

      {/* Duplicate Workout Plan Modal */}
      <ModalDialog
        open={Boolean(dupTarget)}
        onClose={() => {
          if (!duplicateSchema.isPending) {
            setDupTarget(null);
            setDupTitle("");
          }
        }}
        title="Duplicate Workout Plan"
        maxWidthClass="max-w-md"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!dupTarget || !dupTitle.trim()) return;
            duplicateSchema.mutate({ id: dupTarget.id, newTitle: dupTitle.trim() });
          }}
          className="flex flex-col gap-4"
        >
          <p className="text-xs text-on-surface-secondary">
            Create an independent copy of <strong className="text-on-surface">{dupTarget?.title}</strong> with all sections, exercises, target weights, cues, and YouTube links preserved.
          </p>
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-on-surface-secondary">New Plan Name</span>
            <input
              required
              autoFocus
              value={dupTitle}
              onChange={(e) => setDupTitle(e.target.value)}
              placeholder="e.g. Phase 2 — Upper Body"
              className="h-11 rounded-xl bg-surface-input border border-outline-subtle px-3.5 text-sm font-semibold"
            />
          </label>
          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={duplicateSchema.isPending}
              onClick={() => {
                setDupTarget(null);
                setDupTitle("");
              }}
              className="h-10 px-4 rounded-full bg-surface-card-elevated border border-outline-subtle text-sm font-semibold text-on-surface-secondary hover:text-on-surface cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!dupTitle.trim() || duplicateSchema.isPending}
              className="h-10 px-5 rounded-full bg-primary hover:bg-primary-hover disabled:opacity-50 text-on-primary text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Icon name="content_copy" size={16} />
              <span>{duplicateSchema.isPending ? "Duplicating…" : "Create Copy"}</span>
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
